// What the four checks of sign-in send together, on a site that names all it can.
import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/rules/index.ts';
import { judge, SITE, type Canned, type World } from './context.ts';
import { current, gate, POPPY, poppyWith, postsOf } from './mcp.ts';
import { api, endpointsOf, forbidden, IDP, metadata, metadataOf, oauth2, OPENID, RESOURCE, resource, SERVER, site } from './oauth.ts';

const RULES = ['oauth-server-metadata', 'oauth-protected-resource', 'oauth-chain-complete', 'auth-md'];

async function all(files: Record<string, Canned>, world: World = {}) {
  const { ctx, sent } = site(files, world);
  for (const rule of RULES) {
    const check = CHECKS.get(rule);
    if (check?.judges !== 'site') throw new Error(`no site check ${rule}`);
    await check.run(ctx).catch(() => null);
  }
  return sent;
}

describe('the checks of sign-in', () => {
  const issuers = ['https://auth.a.test', IDP, 'https://c.test', 'https://d.test', 'https://e.test'];
  const mcp = [`${SITE}a`, `${SITE}b`, `${SITE}c`];
  const servers = Object.fromEntries(mcp.map((url) => [url, gate('Bearer')]));

  it('read the endpoints of every server and ask none, with GET and without credentials', async () => {
    const sent = await all({
      ...servers, [POPPY]: poppyWith('/a', '/b', '/c'), [RESOURCE]: resource(SITE, ...issuers), [SERVER]: metadata('https://a.test'),
      '/openapi.json': api({ o: oauth2(IDP) }), ...Object.fromEntries(issuers.map((issuer) => [`${issuer}${SERVER}`, metadata(issuer)])),
    });
    expect(forbidden(sent, ['https://a.test', ...issuers], mcp)).toEqual([]);
    // each of the first 3 servers is asked for its metadata alone
    expect(sent.filter(({ url }) => issuers.includes(new URL(url).origin)).map(({ method, url }) => `${method} ${url}`))
      .toEqual(issuers.slice(0, 3).map((issuer) => `GET ${issuer}${SERVER}`));
    // the exchange with the MCP servers is the one of the MCP checks
    expect(postsOf(sent).every(({ url }) => mcp.includes(url))).toBe(true);
    expect(postsOf(sent).length).toBeLessThanOrEqual(12);
  });

  it('send no POST in a run without mcp-server-responds, and say what they do not know', async () => {
    const world = { without: ['mcp-server-responds'] };
    const home = { body: '<!doctype html>', type: 'text/html' };
    const files = { ...servers, '/': home, '/b': current(), [POPPY]: poppyWith('/a', '/b') };
    expect((await all(files, world)).map(({ method }) => method)).not.toContain('POST');
    // the 401 of a GET is enough
    await expect(judge('oauth-protected-resource', files, undefined, undefined, world)).resolves
      .toMatchObject({ status: 'fail', message: expect.stringContaining('the MCP server asks for sign-in') });
    for (const rule of RULES) {
      await expect(judge(rule, { [POPPY]: poppyWith('/b'), '/b': current(), '/': home }, undefined, undefined, world), rule).resolves
        .toMatchObject({ status: 'skip', message: expect.stringContaining(`; the MCP server at ${SITE}b may ask for sign-in: it was not asked`) });
    }
  });

  it('name a linked address that may be an MCP server and was not asked', async () => {
    const files = { '/': { body: '<!doctype html><a href="/mcp">MCP</a>', type: 'text/html' }, '/mcp': current() };
    await expect(judge('auth-md', files, undefined, undefined, { without: ['mcp-server-responds'] })).resolves
      .toMatchObject({ status: 'skip', message: expect.stringContaining(`; ${SITE}mcp may be an MCP server: it was not asked`) });
  });

  it('ask for at most 20 documents when none is there', async () => {
    const paths = ['https://auth.a.test/t', `${IDP}/t`, 'https://c.test/t', 'https://d.test/t'];
    const sent = await all({ ...servers, [POPPY]: poppyWith('/a', '/b', '/c'), [RESOURCE]: resource('https://a.test/x', ...paths), '/openapi.json': api({ o: oauth2(IDP) }) });
    const documents = metadataOf(sent);
    expect(new Set(documents).size).toBe(documents.length);
    // the site's own 3, one for each MCP server, 2 for the API, and 3 for each of 3 servers
    expect(documents).toHaveLength(3 + 3 + 2 + 9);
    expect(new Set(documents.map((url) => new URL(url).host))).toEqual(new Set(['a.test', 'api.a.test', 'auth.a.test', 'idp.test', 'c.test']));
  });

  it('do not follow a site that sends every address to the start of a sign-in', async () => {
    const start = `${endpointsOf(IDP)['authorization_endpoint']}?client_id=1&response_type=code`;
    const paths = [RESOURCE, SERVER, OPENID, '/auth.md'];
    const sent = await all(Object.fromEntries(paths.map((path) => [path, { to: start }])));
    expect(sent.map(({ url }) => url)).toEqual(expect.arrayContaining(paths.map((path) => new URL(path, SITE).href)));
    expect(sent.filter(({ url }) => new URL(url).host !== 'a.test')).toEqual([]);
  });

  it('do not take an endpoint for a document, wherever it is named', async () => {
    const { authorization_endpoint: authorize, token_endpoint: token, registration_endpoint: register } = endpointsOf('https://a.test');
    const sent = await all({
      ...servers, [POPPY]: poppyWith('/a'), '/a': gate(`Bearer resource_metadata="${token}"`),
      [RESOURCE]: resource(SITE, authorize, token, register),
      [SERVER]: metadata('https://a.test', { agent_auth: { skill: register, claim_uri: `${SITE}claim`, register_uri: register } }),
    });
    expect(forbidden(sent, ['https://a.test'], mcp)).toEqual([]);
    expect(sent.some(({ url }) => url.includes('claim'))).toBe(false);
  });
});
