import { describe, expect, it, vi } from 'vitest';
import { createFetcher, NotAskedError, USER_AGENT } from '../../src/own/fetcher.ts';
import { selectPages } from '../../src/own/pages.ts';
import type { Allowed } from '../../src/own/local.ts';
import type { Deps } from '../../src/types.ts';

const URL_A = 'https://a.test/';
const MB = 1024 * 1024;

type Answer = (url: string, init: RequestInit) => Response | Promise<Response>;

// Stub deps. `timers` holds every timer started, so that a test can
// expire one; `asked` holds every request made.
function stub(answer: Answer = () => new Response('ok'), allowed: Allowed = { local: false, trusted: [], site: 'a.test' }) {
  const asked: Array<{ url: string; init: RequestInit; headers: Headers }> = [];
  const timers: Array<{ ms: number; expire: () => void; cancelled: boolean }> = [];
  const sleep = vi.fn(async (_ms: number) => {});
  const deps: Deps = {
    fetch: async (input, init = {}) => {
      asked.push({ url: String(input), init, headers: new Headers(init.headers) });
      return answer(String(input), init);
    },
    sleep,
    log: () => {},
    startTimer: (ms, expire) => {
      const timer = { ms, expire, cancelled: false };
      timers.push(timer);
      return () => { timer.cancelled = true; };
    },
    lookup: async () => [], idle: () => 0, resolve: async () => ['93.184.216.34'],
  };
  return { asked, timers, sleep, deps, fetcher: createFetcher(deps, '1.2.3', allowed) };
}

const redirect = (location: string, status = 301): Response =>
  new Response('moved', { status, headers: { location } });

// lets every pending promise callback run
const settle = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

// a body of the chunks given that stays open unless `end`
function streamed(chunks: Uint8Array[], end = true) {
  const state = { cancelled: false };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      if (end) controller.close();
    },
    cancel() { state.cancelled = true; },
  });
  return { state, response: new Response(body) };
}

describe('createFetcher', () => {
  it('gives the status, headers and body of any answer', async () => {
    const { fetcher } = stub(() => new Response('gone', { status: 404, headers: { 'x-a': 'b' } }));
    const fetched = await fetcher.get(URL_A);
    expect(fetched).toMatchObject({
      url: URL_A, finalUrl: URL_A, status: 404, body: 'gone', truncated: false, redirects: [],
    });
    expect(fetched.headers.get('x-a')).toBe('b');
  });

  it('gives an empty body when the answer has none', async () => {
    const { fetcher } = stub(() => new Response(null, { status: 204 }));
    expect(await fetcher.get(URL_A)).toMatchObject({ body: '', truncated: false });
  });

  it('decodes the body as UTF-8, across chunks', async () => {
    const bytes = new TextEncoder().encode('héllo');
    const { fetcher } = stub(() => streamed([bytes.slice(0, 2), bytes.slice(2)]).response);
    expect((await fetcher.get(URL_A)).body).toBe('héllo');
  });

  it('counts the bytes of the body, not its characters', async () => {
    const { fetcher } = stub((url) => new Response(url === URL_A ? 'é' : null));
    expect((await fetcher.get(URL_A)).bytes).toBe(2);
    expect((await fetcher.get('https://a.test/b')).bytes).toBe(0);
  });

  it('asks once for one URL and variant', async () => {
    const { fetcher, asked } = stub();
    const [first, second] = await Promise.all([fetcher.get(URL_A), fetcher.get(URL_A, {})]);
    expect(second).toBe(first);
    expect(await fetcher.get(URL_A)).toBe(first);
    expect(asked).toHaveLength(1);
  });

  it('asks again for another accept or userAgent', async () => {
    const { fetcher, asked } = stub();
    await fetcher.get(URL_A);
    await fetcher.get(URL_A, { accept: 'text/markdown' });
    await fetcher.get(URL_A, { userAgent: 'bot' });
    await fetcher.get(URL_A, { accept: 'bot' });
    expect(asked).toHaveLength(4);
    expect(asked[1]!.headers.get('accept')).toBe('text/markdown');
    expect(asked[0]!.headers.has('accept')).toBe(false);
  });

  it('repeats a request for each number of `again`, and sends the same one', async () => {
    const { fetcher, asked } = stub();
    const plain = await fetcher.get(URL_A);
    const first = await fetcher.get(URL_A, { again: 1 });
    expect(first).not.toBe(plain);
    await fetcher.get(URL_A, { again: 2 });
    expect(asked).toHaveLength(3);
    expect(await fetcher.get(URL_A, { again: 1 })).toBe(first);
    expect(await fetcher.get(URL_A)).toBe(plain);
    expect(asked).toHaveLength(3);
    for (const { url, headers } of asked) {
      expect([url, [...headers]]).toEqual([URL_A, [...asked[0]!.headers]]);
    }
  });

  it('names itself unless the variant names another agent', async () => {
    const { fetcher, asked } = stub();
    await fetcher.get(URL_A);
    await fetcher.get(URL_A, { userAgent: 'GPTBot' });
    expect(USER_AGENT('1.2.3'))
      .toBe('agentic-rollcall/1.2.3 (+https://agentic-rollcall.andrewconnell.com/)');
    expect(asked[0]!.headers.get('user-agent')).toBe(USER_AGENT('1.2.3'));
    expect(asked[1]!.headers.get('user-agent')).toBe('GPTBot');
  });

  it('keeps a rejected request', async () => {
    const { fetcher, asked } = stub(() => { throw new TypeError('fetch failed'); });
    await expect(fetcher.get(URL_A)).rejects.toThrow('fetch failed');
    await expect(fetcher.get(URL_A)).rejects.toThrow('fetch failed');
    expect(asked).toHaveLength(1);
  });

  it('follows redirects by hand and records each hop', async () => {
    const answers: Record<string, () => Response> = {
      [URL_A]: () => redirect('/b'),
      'https://a.test/b': () => redirect('https://b.test/c', 308),
      'https://b.test/c': () => new Response('there'),
    };
    const { fetcher, asked } = stub((url) => answers[url]!());
    expect(await fetcher.get(URL_A, { accept: 'text/html' })).toMatchObject({
      url: URL_A, finalUrl: 'https://b.test/c', status: 200, body: 'there',
      redirects: [
        { from: URL_A, to: 'https://a.test/b', status: 301 },
        { from: 'https://a.test/b', to: 'https://b.test/c', status: 308 },
      ],
    });
    expect(asked.map(({ init }) => init.redirect)).toEqual(['manual', 'manual', 'manual']);
    expect(asked[2]!.headers.get('accept')).toBe('text/html');
  });

  it.each([302, 303, 307])('follows a %i', async (status) => {
    const { fetcher } = stub((url) => (url === URL_A ? redirect('/b', status) : new Response()));
    expect((await fetcher.get(URL_A)).finalUrl).toBe('https://a.test/b');
  });

  it('takes a redirect status without a location, and a 3xx that is not one, as the answer', async () => {
    const { fetcher } = stub((url) => (url === URL_A
      ? new Response(null, { status: 301 })
      : new Response(null, { status: 304, headers: { location: '/x' } })));
    expect(await fetcher.get(URL_A)).toMatchObject({ status: 301, redirects: [] });
    expect(await fetcher.get('https://a.test/b')).toMatchObject({ status: 304, redirects: [] });
  });

  it('follows ten redirects and rejects an eleventh', async () => {
    const chain = (length: number) => stub((url) => {
      const n = Number(new URL(url).pathname.slice(1));
      return n < length ? redirect(`/${n + 1}`) : new Response();
    });
    expect((await chain(10).fetcher.get(URL_A)).redirects).toHaveLength(10);
    const eleven = chain(11);
    await expect(eleven.fetcher.get(URL_A)).rejects.toThrow('more than 10 redirects');
    expect(eleven.asked).toHaveLength(11);
  });

  it.each([
    ['file:///etc/passwd', 'a redirect to a URL that is not http or https'],
    ['http://[', 'a redirect to a URL that cannot be read'],
  ])('rejects a redirect to %s', async (location, reason) => {
    const { fetcher, asked } = stub(() => redirect(location));
    await expect(fetcher.get(URL_A)).rejects.toThrow(reason);
    expect(asked).toHaveLength(1);
  });

  it('keeps 5 MB of a body whole', async () => {
    const { fetcher } = stub(() => streamed([new Uint8Array(5 * MB).fill(97)]).response);
    const fetched = await fetcher.get(URL_A);
    expect(fetched.body).toHaveLength(5 * MB);
    expect(fetched).toMatchObject({ bytes: 5 * MB, truncated: false });
  });

  it('cuts a larger body and stops the download', async () => {
    const chunk = new Uint8Array(2 * MB).fill(97);
    const { response, state } = streamed([chunk, chunk, chunk], false);
    const { fetcher } = stub(() => response);
    const fetched = await fetcher.get(URL_A);
    expect(fetched.body).toHaveLength(5 * MB);
    expect(fetched.truncated).toBe(true);
    expect(fetched.bytes).toBeGreaterThan(5 * MB);
    expect(state.cancelled).toBe(true);
  });

  it('reads no body for `body: false`, and cancels the stream', async () => {
    const { response, state } = streamed([new Uint8Array(10)], false);
    const { fetcher } = stub((url) => (url === URL_A ? redirect('/b') : response));
    const fetched = await fetcher.get(URL_A, { body: false });
    expect(fetched).toMatchObject({
      url: URL_A, finalUrl: 'https://a.test/b', status: 200, body: '', bytes: 0, truncated: false,
      redirects: [{ from: URL_A, to: 'https://a.test/b', status: 301 }],
    });
    expect(state.cancelled).toBe(true);
  });

  it('takes an answer without a body for `body: false`', async () => {
    const { fetcher } = stub(() => new Response(null, { status: 404, headers: { 'x-a': 'b' } }));
    const fetched = await fetcher.get(URL_A, { body: false });
    expect(fetched).toMatchObject({ status: 404, body: '', truncated: false });
    expect(fetched.headers.get('x-a')).toBe('b');
  });

  it('keeps a request without its body apart from the whole one', async () => {
    const { fetcher, asked } = stub();
    expect((await fetcher.get(URL_A, { body: false })).body).toBe('');
    expect((await fetcher.get(URL_A)).body).toBe('ok');
    await fetcher.get(URL_A, { body: false });
    expect(asked).toHaveLength(2);
  });

  describe("with `body: 'markdown'`", () => {
    const page = (size: number) => new TextEncoder().encode(`<!doctype html>${'é'.repeat(size / 2)}`);

    it('keeps only the start of an HTML page, and stops the download', async () => {
      const { response, state } = streamed([page(50 * 1024), page(50 * 1024)], false);
      const { fetcher, asked } = stub(() => response);
      const fetched = await fetcher.get(URL_A, { body: 'markdown' });
      expect(fetched.body).toMatch(/^<!doctype html>é+/);
      expect(Buffer.byteLength(fetched.body)).toBeLessThanOrEqual(64 * 1024 + 2);
      expect(fetched).toMatchObject({ status: 200, truncated: false });
      expect(state.cancelled).toBe(true);
      expect(asked[0]!.headers.has('accept')).toBe(false);
    });

    it('goes by the label for a page that starts with another tag', async () => {
      const chunk = new TextEncoder().encode(`<div>${'a'.repeat(100 * 1024)}`);
      const answer = (type: string) => () => new Response(chunk, { headers: { 'content-type': type } });
      expect((await stub(answer('text/html')).fetcher.get(URL_A, { body: 'markdown' })).body).toHaveLength(64 * 1024);
      expect((await stub(answer('text/plain')).fetcher.get(URL_A, { body: 'markdown' })).body).toHaveLength(chunk.length);
    });

    it('keeps the whole of a short page and of any other file, up to 5 MB', async () => {
      const text = new Uint8Array(6 * MB).fill(97);
      const { fetcher } = stub((url) => (url === URL_A ? new Response(page(100)) : streamed([text]).response));
      expect((await fetcher.get(URL_A, { body: 'markdown' })).body).toBe(new TextDecoder().decode(page(100)));
      expect(await fetcher.get(`${URL_A}b`, { body: 'markdown' })).toMatchObject({ truncated: true });
    });

    it('is kept apart from the whole answer', async () => {
      const { fetcher, asked } = stub(() => new Response(page(MB)));
      const part = await fetcher.get(URL_A, { body: 'markdown' });
      expect((await fetcher.get(URL_A)).body.length).toBeGreaterThan(part.body.length);
      expect(await fetcher.get(URL_A, { body: 'markdown' })).toBe(part);
      expect(asked).toHaveLength(2);
    });
  });

  it('cancels the timer when done, answered or not', async () => {
    const { fetcher, timers } = stub((url) => {
      if (url !== URL_A) throw new TypeError('fetch failed');
      return new Response();
    });
    await fetcher.get(URL_A);
    await expect(fetcher.get('https://a.test/b')).rejects.toThrow();
    expect(timers.map(({ ms, cancelled }) => [ms, cancelled])).toEqual([[20_000, true], [20_000, true]]);
  });

  it.each([
    ['a request that never answers', () => new Promise<Response>(() => {})],
    ['a body that never ends', () => streamed([new Uint8Array(1)], false).response],
    ['a redirect to a request that never answers', (url: string) =>
      (url === URL_A ? redirect('/b') : new Promise<Response>(() => {}))],
  ])('gives up on %s after 20 seconds', async (_, answer: Answer) => {
    const { fetcher, asked, timers } = stub(answer);
    const failed = expect(fetcher.get(URL_A)).rejects.toThrow(/^no answer within 20 seconds$/);
    await settle();
    expect(timers).toHaveLength(1);     // one limit for the whole get
    timers[0]!.expire();
    await failed;
    expect(asked.at(-1)!.init.signal!.aborted).toBe(true);
    expect(timers[0]!.cancelled).toBe(true);
  });

  it('has at most 4 requests in flight, and times none while it waits', async () => {
    const open: Array<() => void> = [];
    let inFlight = 0;
    let most = 0;
    const { fetcher, timers } = stub(async () => {
      most = Math.max(most, ++inFlight);
      await new Promise<void>((resolve) => open.push(resolve));
      inFlight -= 1;
      return new Response();
    });
    const all = Promise.all(Array.from({ length: 9 }, (_, n) => fetcher.get(`https://h${n}.test/`)));
    await settle();
    expect(open).toHaveLength(4);
    expect(timers).toHaveLength(4);
    for (let n = 0; n < 9; n += 1) {
      open[n]!();
      await settle();
    }
    await all;
    expect(most).toBe(4);
  });

  it('frees the place of a request that failed', async () => {
    const { fetcher } = stub((url) => {
      if (url !== URL_A) throw new TypeError('fetch failed');
      return new Response();
    });
    await Promise.allSettled(['b', 'c', 'd', 'e'].map((path) => fetcher.get(URL_A + path)));
    expect((await fetcher.get(URL_A)).status).toBe(200);
  });

  it('waits 100 ms between requests to one host', async () => {
    const order: string[] = [];
    const { fetcher, sleep } = stub((url) => {
      order.push(url);
      return new Response();
    });
    sleep.mockImplementation(async (ms) => { order.push(`sleep ${ms}`); });
    await fetcher.get(URL_A);
    await fetcher.get('https://b.test/');
    expect(sleep).not.toHaveBeenCalled();
    await fetcher.get('https://a.test/b');
    expect(order).toEqual([URL_A, 'https://b.test/', 'sleep 100', 'https://a.test/b']);
  });

  it('spaces requests to one host made at once, redirects among them', async () => {
    const waits: Array<() => void> = [];
    const { fetcher, sleep, asked } = stub((url) =>
      (url === URL_A ? redirect('/moved') : new Response()));
    sleep.mockImplementation(() => new Promise<void>((resolve) => waits.push(resolve)));
    const all = Promise.all([fetcher.get(URL_A), fetcher.get('https://a.test/b')]);
    for (const sent of [1, 2, 3]) {
      await settle();
      expect(asked).toHaveLength(sent);
      expect(waits).toHaveLength(Math.min(sent, 2));     // one wait at a time
      waits[sent - 1]?.();
    }
    await all;
  });

  describe('for a private or local address', () => {
    const LOCAL = 'http://localhost:3000/';
    const refused = 'a private or local address is not asked';

    it('sends no request, to it or to where a redirect leads', async () => {
      const { fetcher, asked } = stub(() => redirect(LOCAL));
      await expect(fetcher.get(LOCAL)).rejects.toThrow(new Error(refused));
      await expect(fetcher.post(LOCAL, {})).rejects.toThrow(refused);
      await expect(fetcher.get(URL_A)).rejects.toThrow(refused);
      expect(asked.map(({ url }) => url)).toEqual([URL_A]);
    });

    it('asks a host that the caller named, at that port only', async () => {
      const { fetcher } = stub(undefined, { local: false, trusted: ['localhost:3000'], site: 'a.test' });
      expect((await fetcher.get(`${LOCAL}x`)).status).toBe(200);
      await expect(fetcher.get('http://localhost:3001/')).rejects.toThrow(refused);
    });

    it('asks any host when the site is local', async () => {
      const { fetcher } = stub(undefined, { local: true, trusted: [], site: 'localhost' });
      expect((await fetcher.get('http://10.0.0.1/')).status).toBe(200);
    });
  });

  it('sends an origin, as a request of its own', async () => {
    const { fetcher, asked } = stub();
    await fetcher.get(URL_A);
    await fetcher.get(URL_A, { origin: 'https://b.test' });
    await fetcher.get(URL_A, { origin: 'https://b.test' });
    expect(asked.map(({ headers }) => headers.get('origin'))).toEqual([null, 'https://b.test']);
  });

  it('gives a redirect itself when the variant follows none, and asks once for both', async () => {
    const { fetcher, asked } = stub((url) => (url === URL_A ? redirect('https://b.test/list', 302) : new Response('there')));
    const unfollowed = await fetcher.get(URL_A, { redirects: false });
    expect(unfollowed).toMatchObject({ url: URL_A, finalUrl: URL_A, status: 302, body: 'moved', redirects: [] });
    expect(unfollowed.headers.get('location')).toBe('https://b.test/list');
    expect(asked.map(({ url }) => url)).toEqual([URL_A]);
    expect(await fetcher.get(URL_A, { redirects: false })).toBe(unfollowed);
    expect(await fetcher.get(URL_A)).toMatchObject({ finalUrl: 'https://b.test/list', body: 'there' });
    expect(asked.map(({ url }) => url)).toEqual([URL_A, 'https://b.test/list']);
  });

  describe('post', () => {
    it('sends JSON under its own name, with the headers given', async () => {
      const { fetcher, asked } = stub(() => new Response('{}', { status: 202 }));
      expect(await fetcher.post(URL_A, { id: 1 }, { headers: { Accept: 'text/event-stream', 'User-Agent': 'x' } }))
        .toMatchObject({ url: URL_A, finalUrl: URL_A, status: 202, body: '{}', redirects: [] });
      const [{ init, headers }] = asked as [(typeof asked)[0]];
      expect(init).toMatchObject({ method: 'POST', body: '{"id":1}', redirect: 'manual' });
      expect([...headers]).toEqual([
        ['accept', 'text/event-stream'], ['content-type', 'application/json'], ['user-agent', USER_AGENT('1.2.3')],
      ]);
    });

    it('keeps no answer', async () => {
      const { fetcher, asked } = stub();
      await fetcher.post(URL_A, { id: 1 });
      await fetcher.post(URL_A, { id: 1 });
      await fetcher.get(URL_A);
      expect(asked.map(({ init }) => init.method)).toEqual(['POST', 'POST', undefined]);
    });

    it.each([
      ['a 302', '/b', 302], ['a 307 on its origin', '/b', 307], ['a 308 on its origin', '/b', 308], ['a 307 to another origin', 'https://b.test/', 307],
      ['a 308 to another scheme', 'http://a.test/', 308], ['a 307 to no URL', 'http://[', 307],
    ])('takes %s as the answer', async (_, location, status) => {
      const { fetcher, asked } = stub(() => redirect(location, status));
      expect(await fetcher.post(URL_A, {})).toMatchObject({ status, body: 'moved', redirects: [] });
      expect(asked).toHaveLength(1);
    });

    it('takes a 307 without a location as the answer', async () => {
      const { fetcher } = stub(() => new Response(null, { status: 307 }));
      expect(await fetcher.post(URL_A, {})).toMatchObject({ status: 307 });
    });

    it('stops at the line that `ends` names, in a stream that stays open', async () => {
      const bytes = new TextEncoder().encode('data: é\r\n\r\ndata: 2\nrest\nmore');
      const { response, state } = streamed([bytes.slice(0, 7), bytes.slice(7, 9), bytes.slice(9)], false);
      const lines: string[] = [];
      const { fetcher } = stub(() => response);
      const { body, truncated } = await fetcher.post(URL_A, {}, {
        ends: (line) => { lines.push(line); return line === 'data: 2'; },
      });
      expect(lines).toEqual(['data: é', '', 'data: 2']);
      expect([body, truncated]).toEqual(['data: é\r\n\r\ndata: 2\nrest\nmore', false]);
      expect(state.cancelled).toBe(true);
    });

    it('reads to the end when no line is the last', async () => {
      const { fetcher } = stub(() => new Response('a\nb'));
      const ends = vi.fn(() => false);
      expect((await fetcher.post(URL_A, {}, { ends })).body).toBe('a\nb');
      expect(ends.mock.calls).toEqual([['a']]);
    });

    it('reads 5 MB without a line end in little time', async () => {
      const chunk = new Uint8Array(1024).fill(97);
      const { fetcher } = stub(() => streamed(Array.from({ length: 5 * 1024 + 1 }, () => chunk)).response);
      const started = Date.now();
      expect(await fetcher.post(URL_A, {}, { ends: () => true })).toMatchObject({ truncated: true });
      expect(Date.now() - started).toBeLessThan(5000);
    });

    it('closes the request when `ends` throws', async () => {
      const { fetcher, asked } = stub(() => streamed([new TextEncoder().encode('a\n')], false).response);
      await expect(fetcher.post(URL_A, {}, { ends: () => { throw new Error('unread'); } })).rejects.toThrow('unread');
      expect(asked[0]!.init.signal!.aborted).toBe(true);
    });

    it('shares the pause and the time limit of the other requests', async () => {
      const { fetcher, sleep, timers } = stub((_, init) =>
        (init.method === 'POST' ? new Promise<Response>(() => {}) : new Response()));
      await fetcher.get(URL_A);
      const failed = expect(fetcher.post(URL_A, {})).rejects.toThrow('no answer within 20 seconds');
      await settle();
      expect(sleep.mock.calls).toEqual([[100]]);
      timers[1]!.expire();
      await failed;
    });
  });

  it('serves page selection', async () => {
    const { fetcher } = stub(() => new Response('<urlset><url><loc>https://a.test/x</loc></url></urlset>'));
    const { pages } = await selectPages({
      site: URL_A, profiles: 'all', dns: [], exclude: [], addons: {}, maxPages: 10, local: false,
      pages: { list: [], sitemap: { url: `${URL_A}sitemap.xml`, include: [], exclude: [], sample: null } },
    }, fetcher);
    expect(pages).toEqual(['https://a.test/x']);
  });
});

describe('an address asked in several ways', () => {
  it('is asked once, whether redirects are followed or not', async () => {
    const { fetcher, asked } = stub((url) => (url === URL_A ? redirect('/b') : new Response('there')));
    await fetcher.get(URL_A, { redirects: false });
    await expect(fetcher.get(URL_A)).resolves.toMatchObject({ url: URL_A, finalUrl: `${URL_A}b`, body: 'there' });
    await expect(fetcher.get(`${URL_A}b`)).resolves.toMatchObject({ url: `${URL_A}b`, body: 'there', redirects: [] });
    await fetcher.get(URL_A, { redirects: false });
    expect(asked.map(({ url }) => url)).toEqual([URL_A, `${URL_A}b`]);
  });

  it('serves a request for its status or for markdown from the whole answer', async () => {
    const { fetcher, asked } = stub();
    await fetcher.get(URL_A);
    await expect(fetcher.get(URL_A, { body: false })).resolves.toMatchObject({ status: 200, body: '', bytes: 0 });
    await expect(fetcher.get(URL_A, { body: 'markdown' })).resolves.toMatchObject({ body: 'ok' });
    expect(asked).toHaveLength(1);
  });

  it('shares a failure', async () => {
    const { asked, fetcher } = stub(() => { throw new Error('reset'); });
    await expect(fetcher.get(URL_A, { redirects: false })).rejects.toThrow('reset');
    await expect(fetcher.get(URL_A)).rejects.toThrow('reset');
    await expect(fetcher.get(URL_A, { body: false })).rejects.toThrow('reset');
    expect(asked).toHaveLength(1);
  });
});

describe('the time a server takes', () => {
  // the idle clock moves on only when a request is made or the fetcher pauses
  function timed(times: number[]) {
    let idle = 1000;
    const world = stub((url) => {
      idle += times.shift()!;
      return url === URL_A ? redirect('/b') : new Response('there');
    });
    world.deps.idle = () => idle;
    world.sleep.mockImplementation(async () => { idle += 500; });
    return world;
  }

  it('is that of the final request only, and not of the redirect before it', async () => {
    const { fetcher, sleep } = timed([300, 40.5]);
    expect((await fetcher.get(URL_A)).waited).toBe(40.5);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('leaves out the pause between two requests to one host', async () => {
    const { fetcher } = timed([7, 20, 30]);
    await fetcher.get(URL_A);
    expect((await fetcher.get(`${URL_A}c`)).waited).toBe(30);
  });

  it('ends when the headers arrive, before the body is read', async () => {
    let idle = 0;
    const world = stub(() => new Response(new ReadableStream({
      pull(controller) { idle += 900; controller.close(); },
    }, { highWaterMark: 0 })));
    world.deps.idle = () => idle;
    expect((await world.fetcher.get(URL_A)).waited).toBe(0);
    expect(idle).toBe(900);
  });
});

describe('a redirect of a page to a sign-in or an act', () => {
  it.each([
    ['/login', true], ['https://sso.a.test/realms/m/protocol/openid-connect/auth?client_id=1', true], ['https://b.test/o/oauth2/v2/auth?x=1', true],
    ['/next?state=1', true], ['/delete-account', false], ['/activate?a=1', false], ['/logout.action', false], ['/cart', false],
  ])('is the answer: %s', async (to, signIn) => {
    const { fetcher, asked } = stub((url) => redirect(url === URL_A ? '/b' : to));
    await expect(fetcher.get(URL_A)).resolves.toMatchObject({
      url: URL_A, finalUrl: `${URL_A}b`, status: 301, body: '', redirects: [{ to: `${URL_A}b` }], unfollowed: { to: new URL(to, URL_A).href, signIn },
    });
    expect(asked).toHaveLength(2);
  });

  it('is followed when it only changes the scheme or the slash', async () => {
    const { fetcher } = stub((url) => (url.startsWith('http:') ? redirect('https://a.test/login/') : new Response('there')));
    await expect(fetcher.get('http://a.test/login')).resolves.toMatchObject({ body: 'there' });
  });
});

describe('the address that a name leads to', () => {
  // `names` gives the addresses of a host, any other fails
  function resolving(names: Record<string, string[]>, answer?: Answer) {
    const made = stub(answer);
    const resolved: string[] = [];
    made.deps.resolve = async (host) => {
      resolved.push(host);
      if (names[host] === undefined) throw new Error('ENOTFOUND');
      return names[host];
    };
    return { ...made, resolved };
  }

  it.each([
    ['10.0.0.5.nip.io', ['10.0.0.5']],
    ['mixed.test', ['93.184.216.34', '192.168.0.1']],
    ['six.test', ['2606:2800:220:1::1', '::ffff:127.0.0.1']],
    ['link.test', ['fe80::1%eth0']],
    // the name of the site itself, and with `www.`
    ['a.test', ['10.0.0.5']],
    ['www.a.test', ['127.0.0.1']],
  ])('is not asked when one of them is private: %s', async (host, addresses) => {
    const { fetcher, asked } = resolving({ [host]: addresses });
    const reason = `${host} resolves to a private or local address, which is not asked`;
    await expect(fetcher.get(`https://${host}/x`)).rejects.toThrow(new NotAskedError(reason));
    await expect(fetcher.post(`https://${host}/x`, {})).rejects.toThrow(reason);
    expect(asked).toEqual([]);
  });

  it('is looked up once for each host, and again for none', async () => {
    const { fetcher, asked, resolved } = resolving({ 'a.test': ['1.1.1.1'], 'b.test': ['1.1.1.1'] },
      (url) => (url === URL_A ? redirect('https://b.test/') : new Response('ok')));
    await fetcher.get(URL_A);
    await Promise.all([fetcher.get('https://a.test/b'), fetcher.get('https://b.test/c'), fetcher.get('http://93.184.216.34/')]);
    expect(resolved).toEqual(['a.test', 'b.test']);
    expect(asked).toHaveLength(5);
  });

  it('is looked up after a redirect too', async () => {
    const { fetcher, asked } = resolving({ 'a.test': ['1.1.1.1'], 'in.test': ['10.0.0.1'] }, () => redirect('https://in.test/'));
    await expect(fetcher.get(URL_A)).rejects.toThrow('in.test resolves to a private');
    expect(asked.map(({ url }) => url)).toEqual([URL_A]);
  });

  it('keeps a host without one from being asked, but not that of the site', async () => {
    const { fetcher, asked } = resolving({ 'none.test': [] });
    await expect(fetcher.get('https://none.test/')).rejects.toThrow('the name none.test could not be resolved, so it is not asked');
    await expect(fetcher.get('https://b.test/')).rejects.toThrow('the name b.test could not be resolved, so it is not asked');
    expect((await fetcher.get(URL_A)).status).toBe(200);
    expect((await fetcher.get('https://www.a.test/')).status).toBe(200);
    expect(asked).toHaveLength(2);
  });

  it('is not looked up for a host that the caller named, or for a local site', async () => {
    for (const allowed of [{ local: false, trusted: ['maps.test'], site: 'a.test' }, { local: true, trusted: [], site: 'localhost' }]) {
      const { deps, fetcher } = stub(undefined, allowed);
      deps.resolve = async () => { throw new Error('looked up'); };
      expect((await fetcher.get('https://maps.test/')).status).toBe(200);
    }
  });
});
