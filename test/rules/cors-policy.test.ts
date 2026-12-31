import { describe, expect, it } from 'vitest';
import { MISSING_PATH } from '../../src/own/check.ts';
import { USER_AGENT } from '../../src/own/fetcher.ts';
import { CHECKS } from '../../src/rules/index.ts';
import { context, judge, SITE, type Answer, type Canned } from './context.ts';

const ORIGIN = 'https://rollcall.example';
const HOME = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const GET = { get: { responses: { '200': {} } } };
const document = (paths: object) => ({ body: JSON.stringify({ openapi: '3.1.0', servers: [{ url: '/v1' }], paths }) });
const run = (files: Record<string, Canned>) => judge('cors-policy', { '/': HOME, ...files });
// answers a request with an origin, and any other with 200
const crossed = (answer: Answer | Error): Canned => (_agent, headers) => (headers.has('origin') ? answer : {});
const served = (answer: Answer | Error) => run({ '/openapi.json': document({ '/a': GET }), '/v1/a': crossed(answer) });
const cors = (origin: string, credentials?: string) => served({
  headers: { 'access-control-allow-origin': origin, ...(credentials === undefined ? {} : { 'access-control-allow-credentials': credentials }) },
});
const AT = `${SITE}v1/a`;

describe('cors-policy', () => {
  it.each([
    ['any origin', '*', undefined], ['the origin that asks', ORIGIN, undefined], ['the origin that asks', ORIGIN, 'false'],
    ['another origin with credentials', 'https://app.a.test', 'true'], ['an origin with a port', 'http://localhost:3000', undefined],
  ])('passes an API that allows %s', async (_name, origin, credentials) => {
    await expect(cors(origin, credentials)).resolves.toEqual({
      status: 'pass', message: `${AT} answers another origin with access-control-allow-origin: ${origin}`,
    });
  });

  it.each(['null', 'https://a.test, https://b.test', 'https://a.test/', 'a.test', '*.a.test'])('warns for the value %s', async (origin) => {
    await expect(cors(origin, 'true')).resolves.toEqual({
      status: 'warn', message: `${AT} answers with access-control-allow-origin: ${origin}, which is neither * nor one origin`,
    });
  });

  it('warns without the header', async () => {
    await expect(served({})).resolves.toEqual({
      status: 'warn', message: `${AT} answers another origin without access-control-allow-origin, so no browser lets that origin read it`,
    });
  });

  it.each(['*', ORIGIN])('fails %s together with credentials', async (origin) => {
    await expect(cors(origin, 'true')).resolves.toEqual({
      status: 'fail', message: `${AT} answers any origin with access-control-allow-origin: ${origin} and allows credentials`,
    });
  });

  it('sends one GET with an origin and without credentials, to the first operation that worked', async () => {
    const { ctx, sent } = context({
      '/': HOME, '/openapi.json': document({ '/a': GET, '/b': GET, '/c': GET, '/cart': GET }), '/v1/b': {}, '/v1/c': {},
    });
    const check = CHECKS.get('cors-policy');
    if (check?.judges !== 'site') throw new Error('no check');
    await check.run(ctx);
    expect(sent.filter(({ url }) => url.startsWith(`${SITE}v1/`))
      .map(({ url, method, headers, body }) => [method, url, headers['origin'], body])).toEqual([
      ['GET', `${SITE}v1/a`, undefined, null], ['GET', `${SITE}v1/b`, undefined, null], ['GET', `${SITE}v1/c`, undefined, null],
      ['GET', `${SITE}v1/b`, ORIGIN, null],
    ]);
    expect(sent.at(-1)!.headers).toEqual({ accept: 'application/json', origin: ORIGIN, 'user-agent': USER_AGENT('1.0.0') });
  });

  it('asks the address that does not exist when no operation worked', async () => {
    await expect(run({
      '/openapi.json': document({ '/a': { post: {} } }),
      [`/v1${MISSING_PATH}`]: { status: 404, headers: { 'access-control-allow-origin': '*' } },
    })).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining(`v1${MISSING_PATH} answers`) });
  });

  it('follows no redirect', async () => {
    await expect(served({ to: '/login' })).resolves.toEqual({
      status: 'skip', message: `${AT} answered with a redirect, which is not followed`,
    });
  });

  it('gives no verdict when the API fails, or refuses the connection', async () => {
    await expect(served({ status: 429 })).rejects.toThrow('answered 429');
    await expect(served(new Error('reset'))).rejects.toThrow('reset');
  });

  it('skips a site without an API', async () => {
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'no description of an API' });
  });
});
