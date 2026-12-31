import { describe, expect, it } from 'vitest';
import { judge, SITE, type Answer, type Canned } from './context.ts';

const AT = `${SITE}.well-known/api-catalog`;
const HOME: Answer = { body: '<!doctype html><title>a</title>', type: 'text/html' };
const LABELLED: Answer = { body: '<!doctype html><a href="/developers">API</a>', type: 'text/html' };
const linkset = (entries: unknown[], type = 'application/linkset+json'): Answer => ({ body: JSON.stringify({ linkset: entries }), type });
const API = { anchor: '/api', 'service-desc': [{ href: '/gone.json' }] };
const run = (files: Record<string, Canned>) => judge('api-catalog', { '/': HOME, ...files });

describe('api-catalog', () => {
  it('passes a linkset that lists an API', async () => {
    await expect(run({ '/.well-known/api-catalog': linkset([API], 'application/linkset+json; profile="x"') }))
      .resolves.toEqual({ status: 'pass', message: `${AT} lists 1 API` });
    await expect(run({ '/.well-known/api-catalog': linkset([{ item: [{ href: '/a' }, { href: '/b' }] }]) }))
      .resolves.toMatchObject({ message: `${AT} lists 2 APIs` });
  });

  it('warns about another media type, another shape and an empty list', async () => {
    const warned = async (answer: Answer) => {
      const found = await run({ '/.well-known/api-catalog': answer });
      expect(found.status).toBe('warn');
      return found.message;
    };
    await expect(warned(linkset([API], 'application/json'))).resolves
      .toBe(`${AT}: it is served as application/json, not application/linkset+json`);
    await expect(warned(linkset([API], ''))).resolves.toContain('served as no media type');
    await expect(warned(linkset([{ anchor: '/a', status: '/s' }]))).resolves
      .toBe(`${AT}: a relation is not a list of objects with href`);
    await expect(warned(linkset([]))).resolves.toBe(`${AT}: it lists no API`);
  });

  it('warns a site whose only sign of an API is a link', async () => {
    await expect(run({ '/': LABELLED })).resolves.toEqual({
      status: 'warn', message: `no API catalog: ${AT} answered 404; the home page links to ${SITE}developers as its API`,
    });
  });

  it('fails a site with an API and no catalog', async () => {
    await expect(run({ '/openapi.json': { body: '{"openapi":"3.1.0","paths":{}}' } })).resolves.toEqual({
      status: 'fail', message: `no API catalog: ${AT} answered 404; ${SITE}openapi.json is an OpenAPI document`,
    });
  });

  it('skips a site without a sign of an API, also one that answers every address the same', async () => {
    await expect(run({})).resolves.toEqual({
      status: 'skip', message: `no sign of an API, and no API catalog: ${AT} answered 404`,
    });
    for (const answer of [HOME, { body: '{"ok":true}', type: 'application/json' }]) {
      const all = Object.fromEntries([
        '/', '/.well-known/api-catalog', '/.well-known/ai-catalog.json', '/.well-known/poppy.json', '/openapi.json',
        '/openapi.yaml', '/.well-known/openapi.json', '/api/openapi.json', '/v1/openapi.json', '/docs/openapi.json',
        '/swagger.json', '/v3/api-docs',
      ].map((path) => [path, answer]));
      for (const rule of ['api-catalog', 'openapi-published', 'openapi-detail']) {
        await expect(judge(rule, all), rule).resolves.toHaveProperty('status', 'skip');
      }
    }
  });

  it('judges a site whose API is known, whatever another file that was not asked for says', async () => {
    const away = { '/.well-known/poppy.json': { to: 'https://b.test/x' } };
    const spec = { '/openapi.json': { body: '{"openapi":"3.1.0","paths":{}}' } };
    await expect(run({ '/': HOME, ...away, ...spec })).resolves.toHaveProperty('status', 'fail');
    await expect(run({ '/': HOME, ...away })).resolves.toHaveProperty('status', 'skip');
    await expect(run({ '/.well-known/api-catalog': { to: 'https://b.test/x' }, ...spec })).resolves.toHaveProperty('status', 'skip');
  });

  it('gives no verdict on absence when something could not be read', async () => {
    await expect(run({ '/.well-known/api-catalog': { status: 500 } })).rejects.toThrow('answered 500');
    for (const home of [HOME, LABELLED]) {
      await expect(run({ '/': home, '/.well-known/poppy.json': { status: 429 } })).resolves
        .toMatchObject({ status: 'skip', message: expect.stringContaining('answered 429') });
    }
    await expect(run({ '/': { ...HOME, headers: { link: '</d>; rel=service-desc' } }, '/d': new Error('reset') }))
      .resolves.toEqual({ status: 'skip', message: 'no description of an API was read: reset' });
  });
});
