// Every request the own scanner makes: each response is kept for the run,
// and a host is not hit harder than the limits here.
import type { Deps } from '../types.ts';
import { isHtml } from './check.ts';
import { registrable } from './docs-address.ts';
import { isPrivateHost, type Allowed } from './local.ts';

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
  // that the site chose, where the next one could be any.
  // 'same-site': so is a redirect that leaves the registrable domain of the address, for a file at an
  // address that the scanner guesses: many sites send those they do not have to a sign-in elsewhere
  redirects?: false | 'same-site';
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

const decode = (bytes: Uint8Array): string => new TextDecoder().decode(bytes);

const LINE_FEED = 10;

// Says of each chunk in turn whether `ends` takes one of the lines that it
// completes for the last. Looks at each byte once, however long a line is.
function lineReader(ends: (line: string) => boolean): (chunk: Uint8Array) => boolean {
  let pieces: Uint8Array[] = [];   // of the line that is not complete
  return (chunk) => {
    let start = 0;
    for (let end = chunk.indexOf(LINE_FEED); end !== -1; end = chunk.indexOf(LINE_FEED, start)) {
      pieces.push(chunk.subarray(start, end));
      const line = decode(Buffer.concat(pieces)).replace(/\r$/, '');
      pieces = [];
      start = end + 1;
      if (ends(line)) return true;
    }
    pieces.push(chunk.subarray(start));
    return false;
  };
}

// Stops the download as soon as the body passes the limit, when `complete`
// says so of a chunk, or, when `unwanted` takes the response by its start for
// one, there.
async function readBody(
  response: Response,
  unwanted: (start: string) => boolean = () => false,
  complete: (chunk: Uint8Array) => boolean = () => false,
): Promise<Pick<Fetched, 'body' | 'bytes' | 'truncated'>> {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let truncated = false;
  if (response.body !== null) {
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const room = MAX_BYTES - bytes;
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
  readBody(response, (body) => isHtml({ headers: response.headers, body }));

// what one call asks for, and how its answers are taken
interface Ask {
  init: { headers: Headers; method?: 'POST'; body?: string };
  read: (response: Response) => ReturnType<typeof readBody>;
  redirect: (response: Response, from: string) => string | null;   // the location to follow
}

const anyRedirect = ({ status, headers }: Pick<Fetched, 'status' | 'headers'>): string | null =>
  (REDIRECTS.has(status) ? headers.get('location') : null);

const isSameSite = (url: string, from: string): boolean =>
  registrable(new URL(url).hostname) === registrable(new URL(from).hostname);

const withinSite = (start: string): Ask['redirect'] => (response, from) => {
  const location = anyRedirect(response);
  const to = location === null ? null : URL.parse(location, from);
  return to !== null && isSameSite(to.href, start) ? location : null;
};

const noRedirect: Ask['redirect'] = () => null;

/** `allowed` says which private or local hosts may be asked; a request to another, or a redirect to it, rejects. */
export function createFetcher(deps: Deps, version: string, { local, trusted }: Allowed): Fetcher {
  const kept = new Map<string, Promise<Fetched>>();
  // The answer kept for the same request, with its redirects followed within the site or anywhere,
  // when it is the same for both: no redirect left the site. Else `send` asks again.
  const shared = async (other: Promise<Fetched>, within: boolean, send: () => Promise<Fetched>): Promise<Fetched> => {
    // what failed within the site fails for both
    const answer = within ? await other.catch(() => null) : await other;
    const same = answer !== null && (within ? answer.redirects.every(({ to }) => isSameSite(to, answer.url))
      : anyRedirect(answer) === null);
    return same ? answer : send();
  };
  const turns = new Map<string, Promise<void>>();  // per host, the last request's
  const waiting: Array<() => void> = [];
  let active = 0;

  // a site, or a file of it, may name any address
  const guard = (url: string): void => {
    const { host, hostname } = new URL(url);
    if (local || trusted.includes(host) || !isPrivateHost(hostname)) return;
    throw new Error('a private or local address is not asked');
  };

  // waits until 100 ms have passed since the host's previous turn
  const pace = (url: string): Promise<void> => {
    const { host } = new URL(url);
    const turn = turns.get(host)?.then(() => deps.sleep(PAUSE_MS)) ?? Promise.resolve();
    turns.set(host, turn);
    return turn;
  };

  const follow = async (url: string, { init, read, redirect }: Ask, signal: AbortSignal): Promise<Fetched> => {
    const redirects: Fetched['redirects'] = [];
    let current = url;
    for (;;) {
      guard(current);
      await pace(current);
      const sent = deps.idle();
      const response = await deps.fetch(current, { ...init, redirect: 'manual', signal });
      const waited = deps.idle() - sent;
      const location = redirect(response, current);
      if (location === null) {
        const { status, headers } = response;
        return { url, finalUrl: current, status, headers, ...await read(response), redirects, waited };
      }
      await response.body?.cancel();
      if (redirects.length === MAX_REDIRECTS) throw new Error(`more than ${MAX_REDIRECTS} redirects`);
      const next = target(location, current);
      redirects.push({ from: current, to: next, status: response.status });
      current = next;
    }
  };

  const limited = async (url: string, ask: Ask): Promise<Fetched> => {
    const controller = new AbortController();
    let cancel!: () => void;      // set by the executor below, which runs at once
    const expired = new Promise<never>((_, reject) => {
      cancel = deps.startTimer(LIMIT_SECONDS * 1000, () => {
        reject(new Error(`no answer within ${LIMIT_SECONDS} seconds`));
        controller.abort();
      });
    });
    try {
      // the race holds even where a request does not heed its signal
      return await Promise.race([follow(url, ask, controller.signal), expired]);
    } finally {
      cancel();
      controller.abort();         // closes what a failure left open
    }
  };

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
      const keyWith = (followed: FetchVariant['redirects']): string =>
        JSON.stringify([url, accept, userAgent, again, body, origin, followed]);
      const key = keyWith(redirects);
      let answer = kept.get(key);
      if (answer === undefined) {
        const headers = new Headers({ 'user-agent': userAgent ?? USER_AGENT(version) });
        if (accept !== undefined) headers.set('accept', accept);
        if (origin !== undefined) headers.set('origin', origin);
        const read: Ask['read'] = body === false ? dropBody : body === 'markdown' ? readMarkdown : (response) => readBody(response);
        const redirect = redirects === false ? noRedirect : redirects === undefined ? anyRedirect : withinSite(url);
        const send = (): Promise<Fetched> => queued(url, { init: { headers }, read, redirect });
        const other = redirects === false ? undefined : kept.get(keyWith(redirects === undefined ? 'same-site' : undefined));
        answer = other === undefined ? send() : shared(other, redirects === 'same-site', send);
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
        read: (response) => readBody(response, undefined, ends && lineReader(ends)),
        redirect: noRedirect,
      });
    },
  };
}
