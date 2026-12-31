// Stub deps for an add-on. `asked` holds every request, `timers` every timer
// started, so that a test can expire one, and `logged` every line of the log.
import type { Deps } from '../../src/types.ts';

export const KEY = 'test-key-0000-0000-0000';

type Answer = (init: RequestInit) => Response | Promise<Response>;

export function stubDeps(answer: Answer) {
  const asked: Array<{ url: string; init: RequestInit; headers: Headers }> = [];
  const timers: Array<{ ms: number; expire: () => void; cancelled: boolean }> = [];
  const logged: string[] = [];
  const deps: Deps = {
    fetch: async (input, init = {}) => {
      asked.push({ url: String(input), init, headers: new Headers(init.headers) });
      return answer(init);
    },
    sleep: async () => {},
    log: (line) => { logged.push(line); },
    startTimer: (ms, expire) => {
      const timer = { ms, expire, cancelled: false };
      timers.push(timer);
      return () => { timer.cancelled = true; };
    },
    lookup: async () => [], idle: () => 0, resolve: async () => [],
  };
  return { asked, timers, logged, deps };
}

/** Each run of 8 characters of the key that `value` holds, in any letter case and whatever is nested in it. */
export function piecesOf(key: string, value: unknown): string[] {
  const shown = [JSON.stringify(value), String(value)].join('\n').toLowerCase();
  const pieces = new Set(Array.from({ length: Math.max(1, key.length - 7) }, (_, at) => key.toLowerCase().slice(at, at + 8)));
  return [...pieces].filter((piece) => shown.includes(piece) || shown.includes(JSON.stringify(piece).slice(1, -1)));
}

/** The ways to write a key that a reader can turn back. */
export const formsOf = (key: string): Array<[string, string]> => [
  ['as it is', key],
  ['in capitals', key.toUpperCase()],
  ['8 characters of it', key.slice(3, 11)],
  ['reversed', [...key].reverse().join('')],
  ['in base64', Buffer.from(key).toString('base64')],
  ['in base64 after other text', Buffer.from(`Bearer ${key}`).toString('base64')],
  ['in base64 after two more bytes', Buffer.from(`x:${key}?`).toString('base64')],
  ['in base64url', Buffer.from(key).toString('base64url')],
  ['in hex', Buffer.from(key).toString('hex')],
  ['percent-encoded', encodeURIComponent(`${key}/`)],
  ['percent-encoded in every character', [...Buffer.from(key)].map((byte) => `%${byte.toString(16)}`).join('')],
  ['with an invisible character in each gap', [...key].join('\ufe0f')],
  ['percent-encoded with an encoded invisible character in each gap', [...key].join('%E2%80%8B')],
  ['in capital hex', Buffer.from(key).toString('hex').toUpperCase()],
];

// lets every pending promise callback run
export const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
