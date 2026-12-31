import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/rules/index.ts';
import { context, judge, SITE, type Answer, type Canned } from './context.ts';

const AT = `${SITE}openapi.json`;
const HOME = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const json = (over: Answer = {}): Answer => ({ body: '{}', type: 'application/json', ...over });
const html = (over: Answer = {}): Answer => ({ ...HOME, ...over });
const content = (...types: string[]) => ({ content: Object.fromEntries(types.map((type) => [type, {}])) });
const run = (files: Record<string, Canned>) => judge('openapi-works', { '/': HOME, ...files });
// one operation for each answer, all with the responses given
const answers = (responses: object, ...given: Canned[]) => run({
  '/openapi.json': {
    body: JSON.stringify({ openapi: '3.1.0', servers: [{ url: '/' }], paths: Object.fromEntries(given.map((_, index) => [`/p${index}`, { get: { responses } }])) }),
  },
  ...Object.fromEntries(given.map((answer, index) => [`/p${index}`, answer])),
});
const OK = { '200': content('application/json') };

describe('openapi-works', () => {
  it('passes when every operation answers as documented', async () => {
    await expect(answers(OK, json(), json())).resolves.toEqual({
      status: 'pass', message: `the 2 operations asked answered as ${AT} says, such as GET /p0 with 200`,
    });
    await expect(answers(OK, json())).resolves.toMatchObject({
      message: `the 1 operation asked answered as ${AT} says, such as GET /p0 with 200`,
    });
  });

  it.each<[string, object, Answer]>([
    ['another kind of JSON', OK, json({ type: 'application/hal+json; charset=utf-8' })],
    ['a documented kind of JSON answered as plain JSON', { '200': content('application/vnd.a+json') }, json()],
    ['text/xml for application/xml', { '200': content('application/xml') }, json({ type: 'text/xml' })],
    ['a range of statuses', { '2xx': content('*/*') }, json({ status: 201 })],
    ['a range of media types', { '200': content('text/*') }, json({ type: 'text/csv' })],
    ['a default response', { default: content('text/csv') }, json({ type: 'text/csv' })],
    ['a response without a media type in the document', { '200': {} }, json()],
    ['HTML for a response in another file', { '200': { $ref: 'r.json#/a' } }, html()],
    ['HTML that is documented', { '200': content('text/html') }, html()],
    ['a documented 404', { ...OK, '404': content('application/problem+json') }, json({ status: 404 })],
    ['a documented range of errors', { ...OK, '4XX': {} }, html({ status: 404 })],
  ])('passes %s', async (_name, responses, answer) => {
    await expect(answers(responses, answer)).resolves.toHaveProperty('status', 'pass');
  });

  it.each<[string, object, Answer]>([
    ['answered 400, which is not documented', OK, json({ status: 400 })],
    ['answered 201, which is not documented', OK, json({ status: 201 })],
    ['answered 404, which only the default response covers', { ...OK, default: {} }, json({ status: 404 })],
    ['answered text/csv, not application/json', OK, json({ type: 'text/csv' })],
    ['answered no media type, not application/json', OK, json({ type: '' })],
    ['answered 404 with no media type, not application/json', { ...OK, '404': content('application/json') }, { status: 404, type: '' }],
    ['answered HTML, which is not documented', { '200': {} }, html()],
    ['answered 404 with text/html, not application/json', { ...OK, '404': content('application/json') }, html({ status: 404 })],
    ['answered 401, as for a sign-in that is not documented', OK, json({ status: 401 })],
    ['answered 403, as for a sign-in that is not documented', { ...OK, '403': {} }, json({ status: 403 })],
    ['met bot protection: the header cf-mitigated: challenge', OK, html({ headers: { 'cf-mitigated': 'challenge' } })],
  ])('warns when an operation %s', async (why, responses, answer) => {
    await expect(answers(responses, answer)).resolves.toEqual({
      status: 'warn', message: `1 of the 1 operation asked did not answer as ${AT} says: GET /p0 ${why}`,
    });
  });

  it.each<[string, Answer]>([
    ['answered 404, which is not documented', json({ status: 404 })],
    ['answered 405, which is not documented', json({ status: 405 })],
    ['answered 410, which is not documented', html({ status: 410 })],
    ['answered a web page, not application/json', html()],
  ])('fails when every operation %s', async (why, answer) => {
    await expect(answers(OK, answer, answer)).resolves.toEqual({
      status: 'fail', message: `none of the 2 operations asked works as ${AT} says: GET /p0 ${why}`,
    });
  });

  it('only warns when the document names no server, which can be elsewhere', async () => {
    const paths = { '/v1/items': { get: { responses: OK } } };
    await expect(run({ '/openapi.json': { body: JSON.stringify({ openapi: '3.1.0', paths }) } })).resolves.toEqual({
      status: 'warn', message: `1 of the 1 operation asked did not answer as ${AT} says: GET /v1/items answered 404, which is not documented`
        + '; it names no server, so the API may be elsewhere',
    });
  });

  it('asks nothing of the host that a document without servers was read from, when that is not the site', async () => {
    const paths = { '/v1/items': { get: { responses: OK } } };
    const { ctx, asked } = context({
      '/': { ...HOME, headers: { link: '<https://docs.b.test/openapi.json>; rel="service-desc"' } },
      'https://docs.b.test/openapi.json': { body: JSON.stringify({ openapi: '3.1.0', paths }) },
    });
    for (const rule of ['openapi-works', 'api-errors', 'api-rate-limits', 'cors-policy']) {
      const check = CHECKS.get(rule);
      await expect(check?.judges === 'site' && check.run(ctx), rule).resolves.toHaveProperty('status', 'skip');
    }
    expect(asked.filter((url) => url.includes('/v1/') || url.includes('rollcall-missing'))).toEqual([]);
  });

  it.each<[string, Canned]>([
    ['a match', json()], ['a refusal', { status: 403 }], ['a redirect', { to: '/x' }],
  ])('only warns for a broken operation beside %s', async (_name, other) => {
    await expect(answers(OK, other, { status: 404 })).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('GET /p1 answered 404'),
    });
  });

  it('judges the rest when one is too busy, fails or redirects', async () => {
    await expect(answers(OK, { status: 503 }, json(), { to: '/x' })).resolves.toMatchObject({
      status: 'pass', message: expect.stringContaining('the 1 operation asked'),
    });
  });

  it('gives no verdict when none answered, or when what is broken may be a failure', async () => {
    await expect(answers(OK, { status: 429 }, { status: 500 })).rejects.toThrow('/p0 answered 429');
    await expect(answers(OK, { status: 404 }, { status: 500 })).rejects.toThrow('/p1 answered 500');
  });

  it('skips when every operation redirects, which is not followed', async () => {
    await expect(answers({ ...OK, '302': {} }, { to: '/cart' })).resolves.toEqual({
      status: 'skip', message: `${SITE}p0 answered with a redirect, which is not followed`,
    });
  });

  it('skips a document that names nothing safe to ask', async () => {
    const document = { openapi: '3.1.0', paths: { '/a': { post: {} }, '/cart': { get: { responses: OK } } } };
    await expect(run({ '/openapi.json': { body: JSON.stringify(document) } })).resolves.toEqual({
      status: 'skip',
      message: `${AT} names nothing that is safe to ask: 1 not GET, 1 held back by its address or name `
        + '(GET /cart: its address holds "cart", and asking it could change something)',
    });
    await expect(run({ '/openapi.json': { body: JSON.stringify({ openapi: '3.1.0', paths: {} }) } })).resolves.toEqual({
      status: 'skip', message: `${AT} names nothing that is safe to ask: it has no operation`,
    });
  });

  it('skips a site without a document, and gives no verdict when one could not be read', async () => {
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'no description of an API' });
    const named = { ...HOME, headers: { link: '</d>; rel=service-desc' } };
    await expect(run({ '/': named, '/d': { status: 403 } })).resolves
      .toEqual({ status: 'skip', message: `no description of an API was read: ${SITE}d answered 403` });
    await expect(run({ '/': named, '/d': { status: 500 } })).resolves
      .toEqual({ status: 'skip', message: `no description of an API was read: ${SITE}d answered 500` });
  });
});
