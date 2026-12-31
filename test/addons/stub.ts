// Stub deps for an add-on. `asked` holds every request, `timers` every timer
// started, so that a test can expire one, and `logged` every line of the log.
import type { Deps } from '../../src/types.ts';

export const KEY = 'test-key-0000';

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

/** Each run of 8 characters of the key that `value` holds, whatever is nested in it. */
export function piecesOf(key: string, value: unknown): string[] {
  const shown = [JSON.stringify(value), String(value)].join('\n');
  const pieces = new Set(Array.from({ length: Math.max(1, key.length - 7) }, (_, at) => key.slice(at, at + 8)));
  return [...pieces].filter((piece) => shown.includes(piece) || shown.includes(JSON.stringify(piece).slice(1, -1)));
}

// lets every pending promise callback run
export const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
