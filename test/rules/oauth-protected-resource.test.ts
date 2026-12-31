import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned, type World } from './context.ts';
import { catalog, CATALOG, current, gate, html, json, POPPY, poppyWith } from './mcp.ts';
import { api, gated, IDP, oauth2, RESOURCE, resource } from './oauth.ts';

const run = (files: Record<string, Canned>, world: World = {}) =>
  judge('oauth-protected-resource', { '/': html('Hi'), ...files }, undefined, undefined, world);
const AT = `https://a.test${RESOURCE}`;
const MCP = `${SITE}mcp`;

describe('oauth-protected-resource', () => {
  it('passes a document that names the address it was looked up for', async () => {
    for (const address of ['https://a.test', SITE]) {
      await expect(run({ [RESOURCE]: resource(address) })).resolves.toEqual({ status: 'pass', message: `${AT} names the resource ${address}` });
    }
    await expect(run({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: resource(`${MCP}/`) })).resolves
      .toEqual({ status: 'pass', message: `${AT}/mcp names the resource ${MCP}/` });
  });

  it('passes a document at the root that names a resource or an MCP endpoint there', async () => {
    await expect(run({ ...gated('Bearer'), [RESOURCE]: resource(MCP) })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ ...gated('Bearer'), [RESOURCE]: resource(SITE) })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ [POPPY]: poppyWith('/mcp'), '/mcp': current(), [RESOURCE]: resource(MCP) })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ '/openapi.json': api({ o: oauth2(IDP) }), [`https://api.a.test${RESOURCE}`]: resource('https://api.a.test') })).resolves
      .toHaveProperty('status', 'pass');
  });

  it('counts several documents', async () => {
    await expect(run({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: resource(MCP), [RESOURCE]: resource(SITE) })).resolves
      .toEqual({ status: 'pass', message: `2 documents name the right resource, the first at ${AT}` });
  });

  it('warns about another address on the same origin, or on the host with www.', async () => {
    await expect(run({ [RESOURCE]: resource(`${SITE}other`) })).resolves
      .toEqual({ status: 'warn', message: `${AT} names ${SITE}other, which is not the address that agents call` });
    await expect(run({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: resource(SITE) })).resolves.toHaveProperty('status', 'warn');
    await expect(run({ [RESOURCE]: resource('https://www.a.test') })).resolves.toHaveProperty('status', 'warn');
  });

  it('passes the host that the site redirects to', async () => {
    const www = `https://www.a.test${RESOURCE}`;
    await expect(run({ [RESOURCE]: { to: www }, [www]: resource('https://www.a.test') })).resolves.toHaveProperty('status', 'pass');
  });

  it('follows the document to another place on the site, and does not fail one that it did not follow', async () => {
    await expect(run({ [RESOURCE]: { to: `/meta${RESOURCE}` }, [`/meta${RESOURCE}`]: resource(SITE) })).resolves.toHaveProperty('status', 'pass');
    const files = { ...gated('Bearer'), [`${RESOURCE}/mcp`]: { to: '/meta.json' } };
    await expect(run(files)).resolves.toMatchObject({ status: 'skip', message: expect.stringContaining('was not followed') as string });
  });

  it('fails a resource whose documents redirect as every address does, or ask for the token themselves', async () => {
    await expect(run({ ...gated('Bearer'), '/login': html('Log in') }, { rest: { to: '/login' } })).resolves.toHaveProperty('status', 'fail');
    await expect(run({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: { status: 401 } })).resolves.toHaveProperty('status', 'fail');
  });

  it('warns when one resource has a document and another has none', async () => {
    const files = { [POPPY]: poppyWith('/a', '/b'), '/a': gate('Bearer'), '/b': gate('Bearer') };
    const message = `${SITE}b has no document of its own`;
    await expect(run({ ...files, [`${RESOURCE}/a`]: resource(`${SITE}a`) })).resolves
      .toEqual({ status: 'warn', message: `${message}: ${AT}/b answered 404` });
    await expect(run({ ...files, [RESOURCE]: resource(`${SITE}a`) })).resolves
      .toEqual({ status: 'warn', message: `${message}: ${AT} names ${SITE}a` });
  });

  it('fails a document that names another origin or no resource', async () => {
    for (const address of ['https://api.a.test/', 'http://a.test/', `${IDP}/`, 'https://a.test:8443/']) {
      await expect(run({ [RESOURCE]: resource(address) })).resolves
        .toEqual({ status: 'fail', message: `${AT} names ${address}, which is on another origin` });
    }
    for (const address of [undefined, 5, '', 'a.test', '/mcp']) {
      await expect(run({ [RESOURCE]: resource(address, IDP) })).resolves
        .toEqual({ status: 'fail', message: `${AT} has no resource that is an address` });
    }
  });

  it('fails when a resource needs a token and there is no document', async () => {
    await expect(run(gated('Bearer'))).resolves
      .toEqual({ status: 'fail', message: `the MCP server asks for sign-in, but there is no document: ${AT}/mcp answered 404` });
    await expect(run({ '/openapi.json': api({ o: oauth2(IDP) }) })).resolves.toMatchObject({ status: 'fail' });
  });

  it('skips when the document may exist, or belongs to another host', async () => {
    await expect(run(gated(`Bearer resource_metadata="${IDP}/x"`))).resolves
      .toEqual({ status: 'skip', message: `no document could be judged: ${IDP}/x was not asked: it is not on the site` });
    await expect(run({ [CATALOG]: catalog({ data: { name: 'x', url: 'https://mcp.test/mcp' }, url: undefined }), 'https://mcp.test/mcp': gate('Bearer') })).resolves
      .toHaveProperty('status', 'skip');
  });

  it('skips a site without such a document or resource', async () => {
    const none = { status: 'skip', message: 'the site has no protected-resource document, and no resource of its own is known to need a token' };
    await expect(run({})).resolves.toEqual(none);
    await expect(run({ '/': html('<form action="/login"><input type="password"></form>') })).resolves.toEqual(none);
    for (const rest of [html('Hi'), json({ ok: true }), json({ error: 'none', resource: '/x' })]) await expect(run({}, { rest })).resolves.toEqual(none);
  });

  it('gives no verdict on absence when something could not be read', async () => {
    await expect(run({ [RESOURCE]: { status: 503 } })).rejects.toThrow('503');
    await expect(run({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: { status: 429 } })).rejects.toThrow('429');
    await expect(run({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: { status: 429 }, [RESOURCE]: resource(MCP) })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: { status: 503 }, [RESOURCE]: resource('https://a.test/x') })).resolves
      .toHaveProperty('status', 'warn');
    const files = { [POPPY]: poppyWith('/a', '/b'), '/a': gate('Bearer'), '/b': gate('Bearer') };
    await expect(run({ ...files, [`${RESOURCE}/a`]: resource(`${SITE}a`), [`${RESOURCE}/b`]: { status: 500 } })).rejects.toThrow('500');
  });
});
