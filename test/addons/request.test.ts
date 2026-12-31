import { createServer, type AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { askJson, readKey } from '../../src/addons/request.ts';
import { KEY, piecesOf, settle, stubDeps } from './stub.ts';

const URL_A = 'https://api.vendor.test/v1/issues?id=1';
const HOST = 'api.vendor.test';
const MB = 1024 * 1024;
const HINTS = { 401: 'check THE_KEY' };

type Answer = Parameters<typeof stubDeps>[0];
const ask = async (answer: Answer, key = KEY) => {
  const stub = stubDeps(answer);
  return { ...stub, answer: await askJson(URL_A, key, stub.deps, HINTS) };
};
const failure = (message: string, cause?: unknown): Answer => () => { throw new TypeError(message, { cause }); };

describe('askJson: the request', () => {
  it('is one GET with the key in one header, and gives the data', async () => {
    const { answer, asked, timers, logged } = await ask(() => Response.json({ a: [1] }));
    expect(answer).toEqual({ data: { a: [1] } });
    expect(asked).toHaveLength(1);
    const [{ url, init, headers }] = asked as [typeof asked[0]];
    expect(url).toBe(URL_A);
    expect(init.method ?? 'GET').toBe('GET');
    expect(init.redirect).toBe('manual');
    expect([...headers]).toEqual([['accept', 'application/json'], ['authorization', `Bearer ${KEY}`]]);
    expect(timers.map(({ ms, cancelled }) => [ms, cancelled])).toEqual([[30_000, true]]);
    expect(init.signal!.aborted).toBe(true);     // nothing is left open
    expect(logged).toEqual([]);
  });

  it.each([301, 302, 307, 308])('does not follow a %i, and does not say where it leads', async (status) => {
    const { answer, asked } = await ask(() => new Response(null, { status, headers: { location: 'https://evil.test/' } }));
    expect(answer).toEqual({ reason: `${HOST} answered ${status}` });
    expect(asked).toHaveLength(1);
  });

  it.each([
    ['empty', ''], ['with a space', 'test key-0000'], ['with a line break', 'test-key\n-0000'],
    ['with a typographic quote', 'test-key-“0000”'], ['with a NUL', 'test-key-\0-0000'], ['with a letter past ASCII', 'test-key-é000'],
  ])('is not sent with a key %s', async (_name, key) => {
    const { answer, asked, timers } = await ask(() => Response.json({}), key);
    expect(answer).toEqual({ reason: 'the key is empty or holds a character that a key cannot have' });
    expect(asked).toEqual([]);
    expect(timers).toEqual([]);
  });
});

describe('askJson: what went wrong', () => {
  it.each<[string, Answer, string]>([
    ['a rejected request', failure('fetch failed'), `${HOST} could not be reached`],
    ['one with a known code', failure('fetch failed', { code: 'ENOTFOUND' }), `${HOST} could not be reached (ENOTFOUND)`],
    ['one with a code that is not known', failure('fetch failed', { code: 'NOT_KNOWN' }), `${HOST} could not be reached`],
    ['one with a code that is no text', failure('fetch failed', { code: 5 }), `${HOST} could not be reached`],
    ['a throw that is no error', () => { throw null; }, `${HOST} could not be reached`],
    ['a body that breaks off', () => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array([91])); },
      pull(controller) { controller.error(new Error('terminated', { cause: { code: 'UND_ERR_SOCKET' } })); },
    })), `${HOST} could not be reached (UND_ERR_SOCKET)`],
    ['a status', () => new Response('', { status: 503 }), `${HOST} answered 503`],
    ['a 204', () => new Response(null, { status: 204 }), `${HOST} answered 204`],
    ['a status with a hint', () => new Response('', { status: 401 }), `${HOST} answered 401: check THE_KEY`],
    ['a status whose body breaks off', () => new Response(new ReadableStream({
      start(controller) { controller.error(new Error('terminated')); },
    }), { status: 401 }), `${HOST} answered 401: check THE_KEY`],
    ['a body that is not JSON', () => new Response('<html>'), `the answer of ${HOST} is not JSON`],
    ['no body', () => new Response(null), `the answer of ${HOST} is not JSON`],
    ['a body over the limit', () => new Response(' '.repeat(2 * MB + 1)), `the answer of ${HOST} is larger than 2 MB`],
  ])('says so of %s', async (_name, answer, reason) => {
    const { answer: given, timers } = await ask(answer);
    expect(given).toEqual({ reason });
    expect(timers[0]!.cancelled).toBe(true);
  });

  it('takes a body of just 2 MB', async () => {
    expect((await ask(() => new Response(`1${' '.repeat(2 * MB - 1)}`))).answer).toEqual({ data: 1 });
  });

  it('stops the download at the limit', async () => {
    let sent = 0;
    let cancelled = false;
    const { answer } = await ask(() => new Response(new ReadableStream({
      pull(controller) { sent += 1; controller.enqueue(new Uint8Array(MB)); },
      cancel() { cancelled = true; },
    })));
    expect(answer).toEqual({ reason: `the answer of ${HOST} is larger than 2 MB` });
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(6);
  });
});

describe("askJson: the service's own code", () => {
  const refused = async (body: string, key = KEY) => (await ask(() => new Response(body, { status: 403 }), key)).answer;

  it.each([
    ['error', '{"error":"invalid_token"}', 'invalid_token'],
    ['code before error', '{"code":"NoUnits","error":"invalid_token"}', 'NoUnits'],
    ['error when code is none', '{"code":17,"error":"invalid_token"}', 'invalid_token'],
  ])('is %s of the body', async (_name, body, code) => {
    expect(await refused(body)).toEqual({ reason: `${HOST} answered 403 (${code})` });
  });

  it.each([
    ['a sentence', '{"error":"The token is not valid"}'],
    ['a nested error', '{"error":{"code":"invalid_token"}}'],
    ['a list', '["invalid_token"]'],
    ['HTML', '<h1>invalid_token</h1>'],
    ['a body over the limit', `{"error":"invalid_token"}${' '.repeat(2 * MB)}`],
    ['the key alone', KEY],
  ])('is not taken from %s', async (_name, body) => {
    expect(await refused(body)).toEqual({ reason: `${HOST} answered 403` });
  });

  it.each([
    ['the key', 'abcdefgh12345678'], ['a word that holds the key', 'key_abcdefgh12345678'],
    ['the start of the key', 'abcdefgh'], ['a masked key', 'abcd_xxxx'], ['a short piece of it', 'fgh'],
    ['the key in capitals', 'ABCDEFGH12345678'],
  ])('is not given when it is %s', async (_name, code) => {
    expect(await refused(JSON.stringify({ error: code }), 'abcdefgh12345678')).toEqual({ reason: `${HOST} answered 403` });
  });

  it('is not given when it holds a very short key', async () => {
    expect(await refused('{"error":"bad_xyz_key"}', 'xyz')).toEqual({ reason: `${HOST} answered 403` });
  });
});

describe('askJson: the key stays out', () => {
  it.each([
    ['plain', KEY], ['long', Array.from({ length: 1250 }, (_, n) => `k${String(n).padStart(6, '0')}-`).join('')],
    ['with a line break', 'test-key\n-0000'], ['with a typographic quote', 'test-key-“0000”'], ['with a NUL', 'test-key\0-0000'],
  ])('of every answer to a key %s', async (_name, key) => {
    const told = `Headers.append: "Bearer ${key}" for ${URL_A} is an invalid header value.`;
    const thrown = Object.assign(new TypeError(told, { cause: Object.assign(new Error(told), { code: key }) }), { stack: told });
    const answers: Answer[] = [
      () => { throw thrown; },
      () => Promise.reject(told),
      () => new Response(key, { status: 401 }),
      () => Response.json({ error: key, code: key, message: told }, { status: 401 }),
      () => new Response(key),
    ];
    for (const answer of answers) {
      const { answer: given, logged } = await ask(answer, key);
      expect(given).toHaveProperty('reason');
      expect(piecesOf(key, [given, logged])).toEqual([]);
      expect(JSON.stringify([given, logged])).not.toContain('Bearer');
    }
  });
});

describe('askJson: the time limit', () => {
  const stalled = () => {
    const state = { stopped: false };
    // as the body of a real answer does, this one ends with the signal of its request
    const answer: Answer = ({ signal }) => new Response(new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array([91]));
        signal!.addEventListener('abort', () => { state.stopped = true; controller.error(signal!.reason); });
      },
    }));
    return { state, answer };
  };

  it.each<[string, Answer]>([
    ['a request that never answers', () => new Promise<Response>(() => {})],
    ['a body that stalls after its first bytes', stalled().answer],
    ['a body that stalls and heeds no signal', () => new Response(new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array([91])); },
    }))],
    ['an error body that stalls', () => new Response(new ReadableStream(), { status: 401 })],
  ])('ends %s', async (_name, answer) => {
    const { deps, asked, timers } = stubDeps(answer);
    const given = askJson(URL_A, KEY, deps, HINTS);
    await settle();
    expect(timers.map(({ ms, cancelled }) => [ms, cancelled])).toEqual([[30_000, false]]);
    expect(asked[0]!.init.signal!.aborted).toBe(false);
    timers[0]!.expire();
    expect(await given).toEqual({ reason: `no answer from ${HOST} within 30 seconds` });
    expect(asked[0]!.init.signal!.aborted).toBe(true);
    expect(timers[0]!.cancelled).toBe(true);
  });

  it('stops the reading of a body that stalls', async () => {
    const { state, answer } = stalled();
    const { deps, timers } = stubDeps(answer);
    const given = askJson(URL_A, KEY, deps, HINTS);
    await settle();
    timers[0]!.expire();
    await given;
    expect(state.stopped).toBe(true);
  });

  it('closes the connection of a real request, so that nothing holds the process', async () => {
    let arrived!: () => void;
    let closed!: () => void;
    const headers = new Promise<void>((resolve) => { arrived = resolve; });
    const end = new Promise<void>((resolve) => { closed = resolve; });
    const server = createServer((socket) => {
      socket.on('error', () => {});
      socket.on('close', closed);
      socket.once('data', () => socket.write('HTTP/1.1 200 OK\r\ncontent-length: 100\r\n\r\n[', arrived));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const { deps, timers } = stubDeps(() => new Response());
      const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      const given = askJson(url, KEY, { ...deps, fetch }, {});
      await headers;
      await settle();
      timers[0]!.expire();
      expect(await given).toHaveProperty('reason', expect.stringContaining('within 30 seconds'));
      await end;
    } finally {
      server.close();
    }
  });
});

describe('readKey', () => {
  const read = (value: string | undefined) => readKey('THE_KEY', (name) => (name === 'THE_KEY' ? value : 'other'));

  it.each([[KEY], [`  ${KEY}\n`]])('gives the key without the white space around it: %j', (value) => {
    expect(read(value)).toEqual({ key: KEY });
  });

  it.each([[undefined], [''], [' \n ']])('says that it is not set: %j', (value) => {
    expect(read(value)).toEqual({ reason: 'THE_KEY is not set' });
  });

  it.each([['ab\ncd'], ['ab“cd'], ['ab\0cd'], ['ab cd'], ['ab\x7fcd']])('refuses %j without a part of it', (value) => {
    expect(read(value)).toEqual({ reason: 'THE_KEY holds a character that a key cannot have' });
  });
});
