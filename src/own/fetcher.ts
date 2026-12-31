// Every request the own scanner makes: each response is kept for the run,
// and a host is not hit harder than the limits here.
import type { Deps } from '../types.ts';
import { isHtml } from './check.ts';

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
  again?: number;                   // not sent: each number repeats a request that is kept without it
  // `false`: only the status and headers are wanted, and the body is not downloaded.
  // 'markdown': a file is wanted and not a web page, of which only the first 64 KB are kept
  body?: false | 'markdown';
  // `false`: a redirect is the answer, with its status and headers, and is not followed. For an address
  // that the site chose, where the next one could be any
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
}
export interface Fetcher { get(url: string, variant?: FetchVariant): Promise<Fetched> }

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

// Stops the download as soon as the body passes the limit, or, when `unwanted`
// takes the response by its start for one, there.
async function readBody(
  response: Response, unwanted: (start: string) => boolean = () => false,
): Promise<Pick<Fetched, 'body' | 'bytes' | 'truncated'>> {
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let truncated = false;
  if (response.body !== null) {
    const reader = response.body.getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const room = MAX_BYTES - bytes;
      chunks.push(part.value.subarray(0, room));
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
      if (part.value.length > room) {
        truncated = true;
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

type Read = (response: Response) => ReturnType<typeof readBody>;

export function createFetcher(deps: Deps, version: string): Fetcher {
  const kept = new Map<string, Promise<Fetched>>();
  const turns = new Map<string, Promise<void>>();  // per host, the last request's
  const waiting: Array<() => void> = [];
  let active = 0;

  // waits until 100 ms have passed since the host's previous turn
  const pace = (url: string): Promise<void> => {
    const { host } = new URL(url);
    const turn = turns.get(host)?.then(() => deps.sleep(PAUSE_MS)) ?? Promise.resolve();
    turns.set(host, turn);
    return turn;
  };

  const follow = async (
    url: string, headers: Headers, read: Read, follows: boolean, signal: AbortSignal,
  ): Promise<Fetched> => {
    const redirects: Fetched['redirects'] = [];
    let current = url;
    for (;;) {
      await pace(current);
      const response = await deps.fetch(current, { headers, redirect: 'manual', signal });
      const location = follows && REDIRECTS.has(response.status) ? response.headers.get('location') : null;
      if (location === null) {
        const { status, headers: answered } = response;
        return {
          url, finalUrl: current, status, headers: answered, ...await read(response), redirects,
        };
      }
      await response.body?.cancel();
      if (redirects.length === MAX_REDIRECTS) throw new Error(`more than ${MAX_REDIRECTS} redirects`);
      const next = target(location, current);
      redirects.push({ from: current, to: next, status: response.status });
      current = next;
    }
  };

  const limited = async (url: string, headers: Headers, read: Read, follows: boolean): Promise<Fetched> => {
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
      return await Promise.race([follow(url, headers, read, follows, controller.signal), expired]);
    } finally {
      cancel();
    }
  };

  // the time limit starts once the request has its place
  const queued = async (url: string, headers: Headers, read: Read, follows: boolean): Promise<Fetched> => {
    if (active < AT_ONCE) active += 1;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await limited(url, headers, read, follows);
    } finally {
      const next = waiting.shift();   // takes over the place
      if (next === undefined) active -= 1;
      else next();
    }
  };

  return {
    get(url, { accept, userAgent, again, body, redirects } = {}) {
      const key = JSON.stringify([url, accept, userAgent, again, body, redirects]);
      let answer = kept.get(key);
      if (answer === undefined) {
        const headers = new Headers({ 'user-agent': userAgent ?? USER_AGENT(version) });
        if (accept !== undefined) headers.set('accept', accept);
        const read: Read = body === false ? dropBody : body === 'markdown' ? readMarkdown : (response) => readBody(response);
        answer = queued(url, headers, read, redirects !== false);
        kept.set(key, answer);
      }
      return answer;
    },
  };
}
