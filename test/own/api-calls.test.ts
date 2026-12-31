import { describe, expect, it } from 'vitest';
import { callApi, missingCall, operationsToAsk } from '../../src/own/api-calls.ts';
import { MISSING_PATH } from '../../src/own/check.ts';
import { USER_AGENT } from '../../src/own/fetcher.ts';
import { parseOpenApi } from '../../src/own/openapi.ts';
import { CHECKS } from '../../src/rules/index.ts';
import { context, SITE, type Canned, type World } from '../rules/context.ts';

const AT = `${SITE}openapi.json`;
const HOME = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const JSON_OK = { body: '{}', type: 'application/json' };
const GET = { responses: { '200': { content: { 'application/json': {} } } } };
const paths = (...names: string[]) => Object.fromEntries(names.map((name) => [name, { get: GET }]));
const choose = (listed: object, extra: object = {}, site = SITE) =>
  operationsToAsk(site, parseOpenApi(AT, JSON.stringify({ openapi: '3.1.0', paths: listed, ...extra }))!);
const urls = (listed: object, extra: object = {}) => choose(listed, extra).chosen.map(({ url }) => url);
const left = (listed: object, extra: object = {}) => Object.fromEntries(choose(listed, extra).left);

// what a run sent beyond the survey of the site
function world(document: object, files: Record<string, Canned> = {}, over: World = {}) {
  const { ctx, sent } = context(
    { '/': HOME, '/openapi.json': { body: JSON.stringify({ openapi: '3.1.0', ...document }) }, ...files }, [SITE], over,
  );
  const survey = new Set([
    '/', '/.well-known/api-catalog', '/.well-known/ai-catalog.json', '/.well-known/poppy.json', '/poppy.json', '/openapi.json',
  ].map((path) => new URL(path, SITE).href));
  return { ctx, sent, calls: () => sent.filter(({ url }) => !survey.has(url)) };
}

describe('operationsToAsk', () => {
  it('takes the first 3 safe operations, in the order of the document', () => {
    const { chosen, left: out } = choose(paths('/d', '/b', '/a', '/c', '/e'), { servers: [{ url: '/v1/' }] });
    expect(chosen.map(({ url }) => url)).toEqual([`${SITE}v1/d`, `${SITE}v1/b`, `${SITE}v1/a`]);
    expect([...out]).toEqual([['beyond the first 3', 2]]);
  });

  it.each<[string, object, object?]>([
    ['not GET', { '/a': { post: GET, delete: GET, head: GET } }],
    ['deprecated', { '/a': { get: { ...GET, deprecated: true } } }],
    ['with a path template', paths('/a/{id}')],
    ['with a required parameter', { '/a': { get: { ...GET, parameters: [{ name: 'q', in: 'query', required: true }] } } }],
    ['with a required parameter', { '/a': { parameters: [{ name: 'q', in: 'query', required: 'yes' }], get: GET } }],
    ['with a required parameter', { '/a': { get: { ...GET, parameters: [{ $ref: 'other.json#/q' }] } } }],
    ['with parts that cannot be read', { '/a': { get: { ...GET, parameters: Array.from({ length: 101 }, (_, index) => ({ name: `p${index}` })) } } }],
    ['with a required parameter', { '/a': { get: { ...GET, parameters: [{ name: 'q', in: 'path' }] } } }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'blob:https://a.test/x' }] }],
    ['held back by its address or name', { '/a': { get: { ...GET, summary: 'Deletes everything' } } }],
    ['with a request body', { '/a': { get: { ...GET, requestBody: {} } } }],
    ['with a sign-in', { '/a': { get: { ...GET, security: [{ key: [] }] } } }],
    ['with a sign-in', paths('/a'), { security: [{ key: [] }] }],
    ['with a sign-in', { '/a': { get: { ...GET, security: 'key' } } }],
    ['without a documented success', { '/a': { get: { responses: { '302': {}, '404': {} } } } }],
    ['held back by its address or name', { '/a': { get: { ...GET, operationId: 'deleteAll' } } }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'http://a.test' }] }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'https://a.test:8443' }] }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'https://www.a.test' }] }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: '/' }, { url: 'http://localhost:3000' }] }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'https://a.test@b.test/' }] }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'https://user:key@a.test/' }] }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'https://:key@a.test/' }] }],
    ['not on the origin of the site alone', paths('/a'), { servers: [{ url: 'https://{host}/' }] }],
    ['not on the origin of the site alone', { '/a': { servers: [{ url: 'https://b.test' }], get: GET } }],
    ['not on the origin of the site alone', { '/a': { get: { ...GET, servers: [{ url: 'https://b.test' }] } } }],
    ['held back by its address or name', paths('/a?b=1')],
    ['held back by its address or name', paths('/a'), { servers: [{ url: '/v1?b=1' }] }],
    ['held back by its address or name', paths('/a%23b')],
    ['held back by its address or name', paths('/%25252563art')],
    ['held back by its address or name', paths('/%2563art')],
    ['held back by its address or name', paths('/a'), { servers: [{ url: '/checkout' }] }],
    ['held back by its address or name', paths('/items/../logout')],
  ])('leaves out an operation %s', (reason, listed, extra = {}) => {
    const { chosen, left: out } = choose(listed, extra);
    expect(chosen).toEqual([]);
    expect([...out.keys()]).toEqual([reason]);
  });

  it('counts each operation that it leaves out once', () => {
    expect(left({ ...paths('/a', '/cart', '/b/{id}', '/c/{cart}'), '/d': { get: GET, put: GET, post: GET } })).toEqual({
      'not GET': 2, 'with a path template': 2, 'held back by its address or name': 1,
    });
  });

  it('takes an operation that overrides a sign-in, and one with optional parameters or a default response', () => {
    expect(urls({
      '/a': { get: { ...GET, security: [] } },
      '/b': { get: { security: [{}], responses: { default: {} }, parameters: [{ name: 'q', in: 'query', required: false }, { name: 'p' }] } },
      '/c': { get: { security: [], responses: { '2XX': {} } } },
    }, { security: [{ key: [] }] })).toEqual([`${SITE}a`, `${SITE}b`, `${SITE}c`]);
  });

  it('leaves out an operation of Swagger 2.0 whose host cannot be read', () => {
    const { chosen, left: out } = choose(paths('/a'), { openapi: undefined, swagger: '2.0', host: '{host}' });
    expect(chosen).toEqual([]);
    expect([...out.keys()]).toEqual(['not on the origin of the site alone']);
  });

  it('asks the exact origin of a site on a port', () => {
    const { chosen } = choose(paths('/a'), { servers: [{ url: 'http://localhost:3000/v1' }] }, 'http://localhost:3000/');
    expect(chosen.map(({ url }) => url)).toEqual(['http://localhost:3000/v1/a']);
  });

  it.each([
    ['one very long server', [{ url: `/x${'/'.repeat(1_000_000)}a` }]],
    ['very many servers', Array.from({ length: 100_000 }, () => ({ url: '/v1' }))],
  ])('leaves out many operations that share %s, in little time', (_name, servers) => {
    const many = paths(...Array.from({ length: 500 }, (_, index) => `/p${index}`));
    const started = performance.now();
    expect(left(many, { servers })).toEqual({ 'not on the origin of the site alone': 500 });
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('callApi', () => {
  it('sends a GET without body or credentials for each, once for a run', async () => {
    const { ctx, calls } = world({
      servers: [{ url: '/v1' }],
      paths: {
        '/a': { get: { responses: { '200': { content: { 'application/hal+json; v=1': {}, 'text/csv': {} } } } } },
        '/b': { get: { responses: { default: { content: { 'bad\nvalue': {}, 'text/csv': {} } } } } },
        '/c': { get: { responses: { '204': {} } } }, '/d': { get: GET }, '/e': { post: GET }, '/logout': { get: GET },
      },
    }, { '/v1/a': JSON_OK, '/v1/b': JSON_OK, '/v1/c': { status: 500 } });
    const { called, redirected, failed } = await callApi(ctx);
    await callApi(ctx);
    const headers = (accept: string) => ({ accept, 'user-agent': USER_AGENT('1.0.0') });
    expect(calls()).toEqual([
      { url: `${SITE}v1/a`, method: 'GET', headers: headers('application/hal+json'), body: null },
      { url: `${SITE}v1/b`, method: 'GET', headers: headers('text/csv'), body: null },
      { url: `${SITE}v1/c`, method: 'GET', headers: headers('application/json'), body: null },
    ]);
    expect(called.map(({ url, response }) => [url, response.status])).toEqual([[`${SITE}v1/a`, 200], [`${SITE}v1/b`, 200]]);
    expect(redirected).toEqual([]);
    expect(failed).toMatchObject({ error: { message: `${SITE}v1/c answered 500` } });
  });

  it('asks for the media types of Swagger 2.0', async () => {
    const { ctx, calls } = world({
      openapi: undefined, swagger: '2.0', produces: ['text/xml'],
      paths: { '/a': { get: { responses: { '200': {} } } }, '/b': { get: { produces: ['text/csv'], responses: { '200': {} } } } },
    });
    await callApi(ctx);
    expect(calls().map(({ headers }) => headers['accept'])).toEqual(['text/xml', 'text/csv']);
  });

  it('asks Swagger 2.0 without media types for JSON', async () => {
    const { ctx, calls } = world({ openapi: undefined, swagger: '2.0', paths: { '/a': { get: { responses: { '200': {} } } } } });
    await callApi(ctx);
    expect(calls().map(({ headers }) => headers['accept'])).toEqual(['application/json']);
  });

  it.each<[string, unknown, object?]>([
    ['a required parameter beside a reference', { $ref: '#/components/pathItems/A', parameters: [{ name: 'q', in: 'query', required: true }] }],
    ['a server elsewhere beside a reference', { $ref: '#/components/pathItems/A', servers: [{ url: 'https://b.test' }] }],
    ['a method beside a reference', { $ref: '#/components/pathItems/A', get: GET }],
    ['a reference to nothing', { $ref: '#/components/pathItems/B', get: GET }],
    ['a reference to another file', { $ref: 'paths.json#/a', get: GET }],
    ['parameters that are no list', { get: { ...GET, parameters: { q: { required: true } } } }],
    ['a parameter that is no object', { get: { ...GET, parameters: [1] } }],
    ['a parameter in the path', { get: { ...GET, parameters: [{ name: 'a', in: 'path' }] } }],
    ['a server that is a blob', { servers: [{ url: 'blob:https://a.test/x' }], get: GET }],
  ])('sends nothing for %s', async (_name, item) => {
    const { ctx, calls } = world({ paths: { '/a': item }, components: { pathItems: { A: { get: GET } } } });
    await expect(callApi(ctx)).resolves.toMatchObject({ called: [], redirected: [], failed: null });
    expect(calls()).toEqual([]);
  });

  it('sends no media type of the document that is longer than 100 characters', async () => {
    const type = (length: number) => `text/${'a'.repeat(length - 5)}`;
    const answer = (length: number) => ({ get: { responses: { '200': { content: { [type(length)]: {} } } } } });
    const { ctx, calls } = world({ paths: { '/a': answer(100), '/b': answer(101) } });
    await callApi(ctx);
    expect(calls().map(({ headers }) => headers['accept'])).toEqual([type(100), 'application/json']);
  });

  it('follows no redirect, and takes none for an answer', async () => {
    const { ctx, calls } = world({ paths: paths('/a', '/b') }, { '/a': { to: '/cart/add' }, '/b': { status: 300 } });
    await expect(callApi(ctx)).resolves.toMatchObject({ called: [], redirected: [`${SITE}a`, `${SITE}b`], failed: null });
    expect(calls().map(({ url }) => url)).toEqual([`${SITE}a`, `${SITE}b`]);
  });

  it('keeps the first reason of those that failed', async () => {
    const { ctx } = world({ paths: paths('/a', '/b') }, { '/a': new Error('reset'), '/b': { status: 429 } });
    await expect(callApi(ctx)).resolves.toMatchObject({ called: [], failed: { error: { message: 'reset' } } });
  });

  it('asks nothing of a document whose servers are elsewhere, or without a document', async () => {
    const { ctx, calls } = world({ servers: [{ url: 'http://localhost:3000' }, { url: '/' }], paths: paths('/a') });
    await expect(callApi(ctx)).resolves.toMatchObject({ called: [], failed: null });
    expect(calls()).toEqual([]);
    await expect(callApi(context({ '/': HOME }).ctx)).resolves.toMatchObject({ called: [], redirected: [], failed: null });
  });
});

describe('missingCall', () => {
  it('asks one address that does not exist, below the first base apart from the website', async () => {
    const { ctx, calls } = world({ servers: [{ url: '/' }, { url: '/v1' }], paths: paths('/a') });
    await expect(missingCall(ctx)).resolves.toMatchObject({ apart: true, response: { status: 404 } });
    expect(calls()).toEqual([{
      url: `${SITE}v1${MISSING_PATH}`, method: 'GET', body: null,
      headers: { accept: 'application/problem+json, application/json', 'user-agent': USER_AGENT('1.0.0') },
    }]);
  });

  it('asks the website when the API is at its root, and follows no redirect', async () => {
    const { ctx, calls } = world({ paths: paths('/a') }, { [MISSING_PATH]: { to: '/login' } });
    await expect(missingCall(ctx)).resolves.toMatchObject({ apart: false, response: { status: 302 } });
    expect(calls().map(({ url }) => url)).toEqual([`${SITE.slice(0, -1)}${MISSING_PATH}`]);
  });

  it('asks nothing on another origin, below an address that names an act, or without a base', async () => {
    const { ctx, calls } = world({ servers: [{ url: 'https://api.a.test' }, { url: '/checkout' }], paths: paths('/a') });
    await expect(missingCall(ctx)).resolves.toBeNull();
    expect(calls()).toEqual([]);
    await expect(missingCall(context({ '/': HOME }).ctx)).resolves.toBeNull();
  });

  it('rejects when the API was too busy or failed', async () => {
    const { ctx } = world({ paths: paths('/a') }, { [MISSING_PATH]: { status: 503 } });
    await expect(missingCall(ctx)).rejects.toThrow('answered 503');
  });
});

describe('the four checks of the API together', () => {
  const run = async (ctx: ReturnType<typeof context>['ctx']) => {
    const found = [];
    for (const id of ['openapi-works', 'api-errors', 'api-rate-limits', 'cors-policy']) {
      const check = CHECKS.get(id);
      if (check?.judges !== 'site') throw new Error(`no site check ${id}`);
      found.push((await check.run(ctx)).status);
    }
    return found;
  };

  it('send 5 requests, none of them to what a hostile document would have them do', async () => {
    const hostile = paths('/cart/add', '/%63heckout', '/a/../logout', '/x?do=buy', '/order/{id}');
    const { ctx, sent, calls } = world({
      servers: [{ url: '/v1' }],
      paths: { ...hostile, '/z': { delete: GET, servers: [{ url: 'http://169.254.169.254' }], get: GET }, ...paths('/a', '/b', '/c', '/d') },
    }, { '/v1/a': { to: '/v1/cart/add' }, '/v1/b': JSON_OK, '/v1/c': JSON_OK });
    await expect(run(ctx)).resolves.toEqual(['pass', 'warn', 'fail', 'warn']);
    expect(calls().map(({ url }) => url)).toEqual([
      `${SITE}v1/a`, `${SITE}v1/b`, `${SITE}v1/c`, `${SITE}v1${MISSING_PATH}`, `${SITE}v1/b`,
    ]);
    for (const { method, headers, body } of sent) {
      expect([method, body]).toEqual(['GET', null]);
      expect(Object.keys(headers).filter((name) => !['accept', 'origin', 'user-agent'].includes(name))).toEqual([]);
    }
  });

  it('skip and send nothing when nothing may be asked', async () => {
    const { ctx, calls } = world({ servers: [{ url: 'https://api.b.test' }], paths: paths('/a') });
    await expect(run(ctx)).resolves.toEqual(['skip', 'skip', 'skip', 'skip']);
    expect(calls()).toEqual([]);
  });
});
