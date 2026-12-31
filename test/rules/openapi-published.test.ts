import { describe, expect, it } from 'vitest';
import { judge, SITE, type Answer, type Canned } from './context.ts';

const HOME: Answer = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const NAMES: Answer = { ...HOME, headers: { link: '</d>; rel=service-desc' } };
const LABELLED: Answer = { body: '<!doctype html><a href="/developers">API</a>', type: 'text/html' };
const run = (files: Record<string, Canned>) => judge('openapi-published', { '/': HOME, ...files });

describe('openapi-published', () => {
  it('passes a document and names its version', async () => {
    await expect(run({ '/openapi.json': { body: '{"openapi":"3.1.0","paths":{}}' } }))
      .resolves.toEqual({ status: 'pass', message: `${SITE}openapi.json is OpenAPI 3.1.0` });
    await expect(run({ '/swagger.json': { body: '{"swagger":"2.0","paths":{}}' } }))
      .resolves.toEqual({ status: 'pass', message: `${SITE}swagger.json is Swagger 2.0` });
  });

  it('warns about a named description that was not read', async () => {
    await expect(run({ '/': NAMES, '/d': { status: 401 } })).resolves.toEqual({
      status: 'warn', message: `no OpenAPI document was read: ${SITE}d answered 401`,
    });
  });

  it('warns about a named description that is not asked, as its address names an act', async () => {
    await expect(run({ '/': { ...HOME, headers: { link: '</cart>; rel=service-desc' } } })).resolves.toEqual({
      status: 'warn',
      message: `no OpenAPI document was read: ${SITE}cart was not asked: its address holds "cart", and asking it could change something`,
    });
  });

  it('warns a site whose only sign of an API is a link', async () => {
    await expect(run({ '/': LABELLED })).resolves.toEqual({
      status: 'warn', message: `no OpenAPI document was found, and the home page links to ${SITE}developers as its API`,
    });
  });

  it('fails a site with an API and no document', async () => {
    await expect(run({ '/': NAMES })).resolves.toEqual({
      status: 'fail', message: `no OpenAPI document was found, and ${SITE}d is named as a description of the API`,
    });
  });

  it('skips a site without a sign of an API', async () => {
    await expect(run({})).resolves.toEqual({ status: 'skip', message: 'no sign of an API' });
  });

  it('gives no verdict on absence when something could not be read', async () => {
    await expect(run({ '/': NAMES, '/d': { status: 500 } })).rejects.toThrow('answered 500');
    await expect(run({ '/': LABELLED, '/openapi.json': new Error('reset') })).rejects.toThrow('reset');
  });
});
