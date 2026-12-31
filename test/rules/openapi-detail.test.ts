import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned } from './context.ts';

const AT = `${SITE}openapi.json`;
const HOME = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const run = (files: Record<string, Canned>) => judge('openapi-detail', { '/': HOME, ...files });
const judged = (paths: Record<string, unknown>, extra: object = {}) =>
  run({ '/openapi.json': { body: JSON.stringify({ openapi: '3.1.0', paths, ...extra }) } });
const swagger = (paths: Record<string, unknown>, extra: object = {}) =>
  run({ '/openapi.json': { body: JSON.stringify({ swagger: '2.0', paths, ...extra }) } });

const content = (schema?: unknown, type = 'application/json') => ({ content: { [type]: schema === undefined ? {} : { schema } } });
const GOOD = { operationId: 'a', summary: 'Reads', responses: { '200': content({ type: 'object' }) } };
const one = (over: object) => ({ '/a': { get: { ...GOOD, ...over } } });
const BAD = { get: { summary: 'x', responses: GOOD.responses } };

describe('openapi-detail', () => {
  it('passes complete operations', async () => {
    await expect(judged({ '/a': { get: GOOD }, '/b': { get: { ...GOOD, summary: ' ', description: 'Reads' } } }))
      .resolves.toEqual({ status: 'pass', message: `${AT}: all 2 operations are described in full` });
    await expect(judged({ '/a': { get: GOOD } })).resolves
      .toMatchObject({ message: `${AT}: the 1 operation is described in full` });
  });

  it.each([
    ['a parameter with a schema, with content or from another file', {
      parameters: [{ schema: {} }, { content: {} }, { $ref: 'p.json#/a' }],
    }],
    ['no content for 204 and 205', { responses: { '204': {}, '205': {} } }],
    ['a 204 with content', { responses: { '204': content() } }],
    ['responses without content, which have no body', { responses: { '200': { description: 'Updated' }, '201': null } }],
    ['an empty content', { responses: { '200': { content: {} } } }],
    ['only redirects', { responses: { '302': {}, '3XX': {} } }],
    ['a media type that is not JSON or XML', { responses: { '2XX': content(undefined, 'text/csv') } }],
    ['only a default response', { responses: { default: {}, '404': {} } }],
    ['a response from another file', { responses: { '200': { $ref: 'r.json#/a' } } }],
    ['a media type from another file', { responses: { '200': { content: { 'application/json': { $ref: 'm.json' } } } } }],
    ['a boolean schema', { responses: { '201': content(true, 'application/hal+json; charset=utf-8') } }],
  ])('takes %s for described', async (_name, over) => {
    await expect(judged(one(over))).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['has no operationId', { operationId: 1 }],
    ['has no description or summary', { summary: '', description: ' ' }],
    ['has a parameter q without a schema', { parameters: [{ name: 'q', in: 'query', type: 'string' }] }],
    ['has a parameter without a schema', { parameters: [{}] }],
    ['has no success, redirect or default response', { responses: { '404': {} } }],
    ['has no success, redirect or default response', { responses: undefined }],
    ['has a 200 response without a schema', { responses: { '200': content() } }],
    ['has a 201 response without a schema', { responses: { '201': { content: { 'text/xml': null } } } }],
  ])('names the gap: it %s', async (gap, over) => {
    await expect(judged({ ...one(over), '/b': { get: GOOD } })).resolves.toEqual({
      status: 'warn', message: `${AT}: 1 of 2 operations is described in full; GET /a ${gap}`,
    });
  });

  it('judges a response that operations share the same for each', async () => {
    const shared = { get: { ...GOOD, responses: { '200': { $ref: '#/components/responses/R' } } } };
    await expect(judged({ '/a': shared, '/b': shared }, { components: { responses: { R: content() } } }))
      .resolves.toMatchObject({ status: 'fail' });
  });

  it('takes a Swagger 2.0 response without a schema for one without a body', async () => {
    const ok = { ...GOOD, responses: { '200': { description: 'Updated' } }, parameters: [{ name: 'q', in: 'query', type: 'string' }] };
    await expect(swagger({ '/a': { get: ok, head: ok } })).resolves.toHaveProperty('status', 'pass');
  });

  const answers = (status: string, extra: object = {}) =>
    ({ operationId: 'x', summary: 'x', responses: { [status]: { description: 'Updated', ...extra } } });

  it('passes writes and HEAD whose answers have no body', async () => {
    await expect(judged({
      '/a': { get: GOOD, post: answers('201', { headers: { Location: { schema: { type: 'string' } } } }) },
      '/a/{id}': { put: answers('200'), delete: answers('202'), head: answers('200') },
    })).resolves.toEqual({ status: 'pass', message: `${AT}: all 5 operations are described in full` });
  });

  it('does not judge the content of a HEAD answer', async () => {
    await expect(judged({ '/a': { head: answers('200', { content: { 'application/json': {} } }) } }))
      .resolves.toHaveProperty('status', 'pass');
  });

  it('fails when fewer than half are complete', async () => {
    await expect(judged({ '/a': BAD, '/b': BAD, '/c': { get: GOOD } })).resolves.toEqual({
      status: 'fail', message: `${AT}: 1 of 3 operations is described in full; GET /a has no operationId`,
    });
    await expect(judged({ '/a': BAD, '/b': BAD })).resolves.toMatchObject({
      status: 'fail', message: expect.stringContaining('0 of 2 operations are described in full'),
    });
  });

  it('does not fail a single incomplete operation', async () => {
    await expect(judged({ '/a': BAD })).resolves.toHaveProperty('status', 'warn');
  });

  it('says when it read only the first 500 operations', async () => {
    const paths = Object.fromEntries(Array.from({ length: 501 }, (_, index) => [`/p${index}`, { get: GOOD }]));
    await expect(judged(paths)).resolves
      .toMatchObject({ message: `${AT}: all first 500 operations are described in full` });
  });

  it('skips a document without operations, and a site without a document', async () => {
    await expect(judged({})).resolves.toEqual({ status: 'skip', message: `${AT} has no operation` });
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'no OpenAPI document' });
    await expect(run({ '/': { ...HOME, headers: { link: '</d>; rel=service-desc' } }, '/d': { status: 403 } }))
      .resolves.toEqual({ status: 'skip', message: `no OpenAPI document was read: ${SITE}d answered 403` });
  });

  it('gives no verdict when the document could not be read', async () => {
    await expect(run({ '/': { ...HOME, headers: { link: '</d>; rel=service-desc' } }, '/d': { status: 500 } }))
      .resolves.toEqual({ status: 'skip', message: `no description of an API was read: ${SITE}d answered 500` });
  });
});
