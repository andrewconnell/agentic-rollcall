// Every request the own scanner makes: each response is kept for the run,
// and a host is not hit harder than the limits here.
import { isIP } from 'node:net';
import type { Deps } from '../types.ts';
import { isHtml } from './check.ts';
import { sameHostname, samePage } from './access.ts';
import { isPrivateHost, type Allowed } from './local.ts';
import { refusalOfHop, type Unfollowed } from './refusal.ts';

const AT_ONCE = 4;
const PAUSE_MS = 100;              // between requests to one host
const LIMIT_SECONDS = 20;          // for one get, redirects and body included
const MAX_BYTES = 5 * 1024 * 1024;
const START_BYTES = 64 * 1024;     // of a web page that is not wanted
const MAX_REDIRECTS = 10;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export interface FetchVariant {
  accept?: string;
  userAgent?: string;
  origin?: string;                  // sent as the `Origin` header
  again?: number;                   // not sent: each number repeats a request that is kept without it
  // `false`: only the status and headers are wanted, and the body is not downloaded.
  // 'markdown': a file is wanted and not a web page, of which only the first 64 KB are kept
  body?: false | 'markdown';
  // `false`: a redirect is the answer, with its status and headers, and is not followed. For an address
  // that the site chose, where the next one could be any; `files.ts` judges each before it asks it
  redirects?: false;
}
export interface Fetched {
  url: string;
  finalUrl: string;
  status: number;
  headers: Headers;                 // of the final response
  body: string;                     // at most 5 MB; '' or a part of it when the variant says so
  bytes: number;                    // received, decompressed; above 5 MB when truncated
  truncated: boolean;               // the body is larger than 5 MB
  redirects: Array<{ from: string; to: string; status: number }>;
  /**
   * Milliseconds that the thread was idle from sending the final request to its headers. The queue,
   * the pause, the redirects, the body and the scanner's own work are not in it, so it can only be
   * less than the time that the server took.
   */
  waited: number;
  unfollowed?: Unfollowed & { to: string };     // where the last answer leads, when that is not asked
}
export interface PostOptions {
  headers?: Record<string, string>;
  // asked for each whole line of the body as it arrives, without its line end; `true` stops the
  // download, and the answer's `body` is then what was read
  ends?: (line: string) => boolean;
}
export interface Fetcher {
  get(url: string, variant?: FetchVariant): Promise<Fetched>;
  /**
   * Sends JSON, for the opening exchange with an MCP server and nothing else. The answer is not
   * kept. A redirect is the answer, and is not followed.
   */
  post(url: string, json: unknown, options?: PostOptions): Promise<Fetched>;
}

/** A host that is not asked, as it is or may be private. Nothing was sent, so this says nothing of the site. */
export class NotAskedError extends Error {}

export const USER_AGENT = (version: string): string =>
  `agentic-rollcall/${version} (+https://agentic-rollcall.andrewconnell.com/)`;

function target(location: string, from: string): string {
  const url = URL.parse(location, from);
  if (url === null) throw new Error('a redirect to a URL that cannot be read');
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('a redirect to a URL that is not http or https');
  }
  return url.href;
}

// for a variant that wants no body
async function dropBody(response: Response): Promise<Pick<Fetched, 'body' | 'bytes' | 'truncated'>> {
  await response.body?.cancel();
  return { body: '', bytes: 0, truncated: false };
}

const decoder = new TextDecoder();
const decode = (bytes: Uint8Array): string => (bytes.length === 0 ? '' : decoder.decode(bytes));

const LINE_FEED = 10;

// Says of each chunk in turn whether `ends` takes one of the lines that it
// completes for the last. Looks at each byte once, however long a line is.
function lineReader(ends: (line: string) => boolean): (chunk: Uint8Array) => boolean {
  let pieces: Uint8Array[] = [];   // of the line that is not complete
  return (chunk) => {
    let start = 0;
    for (let end = chunk.indexOf(LINE_FEED); end !== -1; end = chunk.indexOf(LINE_FEED, start)) {
      const rest = chunk.subarray(start, end);
      // most lines are whole in one chunk, and a hostile body has millions of them
      const line = decode(pieces.length === 0 ? rest : Buffer.concat([...pieces, rest])).replace(/\r$/, '');
      pieces = [];
      start = end + 1;
      if (ends(line)) return true;
    }
    pieces.push(chunk.subarray(start));
    return false;
  };
}

// Stops the download as soon as the body passes `limit` bytes, when `complete`
// says so of a chunk, or, when `unwanted` takes the response by its start for
// one, there.
export async function readBody(
  response: Response,
  limit = MAX_BYTES,
  unwanted: (start: string) => boolean = () => false,
  complete: (chunk: Uint8Array) => boolean = () => false,
): Promise<Pick<Fetched, 'body' | 'bytes' | 'truncated'>> {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let truncated = false;
  if (response.body !== null) {
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const room = limit - bytes;
      const chunk = part.value.subarray(0, room);
      chunks.push(chunk);
      const before = bytes;
      bytes += part.value.length;
      // asked once, when enough has arrived
      if (before < START_BYTES && bytes >= START_BYTES) {
        const start = decode(Buffer.concat(chunks).subarray(0, START_BYTES));
        if (unwanted(start)) {
          await reader.cancel();
          return { body: start, bytes, truncated: false };
        }
      }
      truncated = part.value.length > room;
      if (truncated || complete(chunk)) {
        await reader.cancel();
        break;
      }
    }
  }
  return { body: decode(Buffer.concat(chunks)), bytes, truncated };
}

// Most sites answer a request for markdown with their whole page. A run asks
// that of every page, so it must not keep them.
const readMarkdown = (response: Response): ReturnType<typeof readBody> =>
  readBody(response, MAX_BYTES, (body) => isHtml({ headers: response.headers, body }));

/** Rejects with `message` at the limit. The signal is aborted when this ends, and the timer is always cancelled. */
export async function withinSeconds<T>(
  seconds: number, message: string, startTimer: Deps['startTimer'], work: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let cancel!: () => void;      // set by the executor below, which runs at once
  const expired = new Promise<never>((_, reject) => {
    cancel = startTimer(seconds * 1000, () => {
      const late = new Error(message);
      reject(late);
      controller.abort(late);    // another call can wait for the same answer
    });
  });
  try {
    // the race holds even where a request does not heed its signal
    return await Promise.race([work(controller.signal), expired]);
  } finally {
    cancel();
    controller.abort();         // closes what a failure left open
  }
}

// what one call asks for, and how its answers are taken
interface Ask {
  init: { headers: Headers; method?: 'POST'; body?: string };
  read: (response: Response) => ReturnType<typeof readBody>;
  redirect: (response: Pick<Fetched, 'status' | 'headers'>, from: string) => string | null;   // the location to follow
  share?: (url: string, send: () => Promise<Fetched>) => Promise<Fetched>;   // gives a kept answer, else sends
}

const anyRedirect = ({ status, headers }: Pick<Fetched, 'status' | 'headers'>): string | null =>
  (REDIRECTS.has(status) ? headers.get('location') : null);

const noRedirect: Ask['redirect'] = () => null;

// how much of a body an answer has: all of it, all but that of a long web page, or none
type Kept = FetchVariant['body'];
// which kept answers serve a request, the one like it first
const SERVES: Array<{ body: Kept; by: Kept[] }> = [
  { body: undefined, by: [undefined] },
  { body: 'markdown', by: ['markdown', undefined] },
  { body: false, by: [false, undefined, 'markdown'] },
];

/** `allowed` says which private or local hosts may be asked; a request to another, or a redirect to it, rejects. */
export function createFetcher(deps: Deps, version: string, { local, trusted, site }: Allowed): Fetcher {
  const kept = new Map<string, Promise<Fetched>>();
  const answers = new Map<string, Promise<Fetched>>();      // to single requests, which several of `kept` can share
  const resolved = new Map<string, Promise<string | null>>();   // per host name, why it is not asked
  const turns = new Map<string, Promise<void>>();  // per host, the last request's
  const waiting: Array<() => void> = [];
  let active = 0;

  // A public name can lead to a private address. A name without an address is not asked, as nothing is
  // known of it; that of the site itself is, so that the report has the reason of a failed request.
  const resolve = async (hostname: string): Promise<string | null> => {
    let addresses: string[] = [];
    try {
      addresses = await deps.resolve(hostname);
    } catch {
      // as for a name without an address
    }
    if (addresses.length === 0) return sameHostname(hostname, site) ? null : `the name ${hostname} could not be resolved, so it is not asked`;
    // an IPv6 address can end in the name of a network card
    return addresses.some((address) => isPrivateHost(address.replace(/%.*$/, '')))
      ? `${hostname} resolves to a private or local address, which is not asked` : null;
  };

  // a site, or a file of it, may name any address
  const guard = async (url: string): Promise<void> => {
    const { host, hostname } = new URL(url);
    if (local) return;
    // the caller named the host, which for the site itself says nothing of where it leads
    if (trusted.includes(host) && !sameHostname(hostname, site)) return;
    if (isPrivateHost(hostname)) throw new NotAskedError('a private or local address is not asked');
    if (isIP(hostname.replace(/^\[|\]$/g, '')) !== 0) return;
    const why = resolved.get(hostname) ?? resolve(hostname);
    resolved.set(hostname, why);
    const reason = await why;
    if (reason !== null) throw new NotAskedError(reason);
  };

  // waits until 100 ms have passed since the host's previous turn
  const pace = (url: string): Promise<void> => {
    const { host } = new URL(url);
    const turn = turns.get(host)?.then(() => deps.sleep(PAUSE_MS)) ?? Promise.resolve();
    turns.set(host, turn);
    return turn;
  };

  // the answer to one request, without following a redirect
  const send = async (url: string, { init, read, redirect }: Ask, signal: AbortSignal): Promise<Fetched> => {
    await pace(url);
    const sent = deps.idle();
    const response = await deps.fetch(url, { ...init, redirect: 'manual', signal });
    const waited = deps.idle() - sent;
    const { status, headers } = response;
    const body = redirect(response, url) === null ? await read(response) : await dropBody(response);
    return { url, finalUrl: url, status, headers, ...body, redirects: [], waited };
  };

  const follow = async (url: string, ask: Ask, signal: AbortSignal): Promise<Fetched> => {
    const redirects: Fetched['redirects'] = [];
    let current = url;
    for (;;) {
      await guard(current);
      const answer = await (ask.share?.(current, () => send(current, ask, signal)) ?? send(current, ask, signal));
      const location = ask.redirect(answer, current);
      if (location === null) return redirects.length === 0 ? answer : { ...answer, url, redirects };
      if (redirects.length === MAX_REDIRECTS) throw new Error(`more than ${MAX_REDIRECTS} redirects`);
      const next = target(location, current);
      const refused = samePage(new URL(current), new URL(next)) ? null : refusalOfHop(new URL(next));
      if (refused !== null) return { ...answer, url, redirects, unfollowed: { ...refused, to: next } };
      redirects.push({ from: current, to: next, status: answer.status });
      current = next;
    }
  };

  const limited = (url: string, ask: Ask): Promise<Fetched> => withinSeconds(
    LIMIT_SECONDS, `no answer within ${LIMIT_SECONDS} seconds`, deps.startTimer, (signal) => follow(url, ask, signal),
  );

  // the time limit starts once the request has its place
  const queued = async (url: string, ask: Ask): Promise<Fetched> => {
    if (active < AT_ONCE) active += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await limited(url, ask);
    } finally {
      const next = waiting.shift();   // takes over the place
      if (next === undefined) active -= 1;
      else next();
    }
  };

  return {
    get(url, { accept, userAgent, again, body, origin, redirects } = {}) {
      const key = JSON.stringify([url, accept, userAgent, again, body, origin, redirects]);
      let answer = kept.get(key);
      if (answer === undefined) {
        const headers = new Headers({ 'user-agent': userAgent ?? USER_AGENT(version) });
        if (accept !== undefined) headers.set('accept', accept);
        if (origin !== undefined) headers.set('origin', origin);
        const read: Ask['read'] = body === false ? dropBody : body === 'markdown' ? readMarkdown : (response) => readBody(response);
        // an address is asked once with the same headers, also when a redirect leads to it
        const share: Ask['share'] = (at, ask) => {
          const keyOf = (holds: Kept): string => JSON.stringify([at, accept, userAgent, again, origin, holds]);
          const { by } = SERVES.find((each) => each.body === body)!;
          const found = by.map((holds) => answers.get(keyOf(holds))).find((each) => each !== undefined) ?? ask();
          if (!answers.has(keyOf(body))) answers.set(keyOf(body), found);
          return body === false ? found.then((whole) => ({ ...whole, body: '', bytes: 0, truncated: false })) : found;
        };
        answer = queued(url, { init: { headers }, read, redirect: redirects === false ? noRedirect : anyRedirect, share });
        kept.set(key, answer);
      }
      return answer;
    },
    post(url, json, { headers: given, ends } = {}) {
      const headers = new Headers(given);
      headers.set('content-type', 'application/json');
      headers.set('user-agent', USER_AGENT(version));
      return queued(url, {
        init: { method: 'POST', headers, body: JSON.stringify(json) },
        read: (response) => readBody(response, undefined, undefined, ends && lineReader(ends)),
        redirect: noRedirect,
      });
    },
  };
}
