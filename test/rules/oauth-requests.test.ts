// What the four checks of sign-in send together, on a site that names all it can.
import { describe, expect, it } from 'vitest';
import { findingFrom } from '../../src/own/files.ts';
import { CHECKS } from '../../src/rules/index.ts';
import { judge, SITE, type Canned, type Sent, type World } from './context.ts';
import { current, gate, POPPY, poppyWith, postsOf } from './mcp.ts';
import { api, endpointsOf, forbidden, IDP, metadata, metadataOf, oauth2, OPENID, RESOURCE, resource, SERVER, site } from './oauth.ts';

const RULES = ['oauth-server-metadata', 'oauth-protected-resource', 'oauth-chain-complete', 'auth-md'];

// runs the checks at once, as the scanner does
async function run(files: Record<string, Canned>, world: World = {}, rules = RULES) {
  const { ctx, sent } = site(files, world);
  const verdicts = await Promise.all(rules.map(async (rule) => {
    const check = CHECKS.get(rule);
    if (check?.judges !== 'site') throw new Error(`no site check ${rule}`);
    return findingFrom(() => check.run(ctx)).then(({ status }) => status, () => 'error' as const);
  }));
  return { sent, verdicts };
}
const all = async (files: Record<string, Canned>, world: World = {}) => (await run(files, world)).sent;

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
    // the first 2 servers, as the API is the third other host. The last two requests tell their files from a catch-all answer
    expect(sent.filter(({ url }) => issuers.includes(new URL(url).origin)).map(({ method, url }) => `${method} ${url}`))
      .toEqual([SERVER, '/rollcall-missing-page-check-7f3a9c'].flatMap((path) => issuers.slice(0, 2).map((issuer) => `GET ${issuer}${path}`)));
    expect(sent.filter(({ url }) => issuers.slice(2).includes(new URL(url).origin))).toEqual([]);
    // the exchange with the MCP servers is the one of the MCP checks
    expect(postsOf(sent).every(({ url }) => mcp.includes(url))).toBe(true);
    expect(postsOf(sent).length).toBeLessThanOrEqual(15);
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

  // the documents of sign-in, and the address that no site has when these checks ask for it
  const spent = (sent: Sent[]) => sent.filter(({ url, headers }) => url.endsWith('/auth.md')
    // the surveys of the MCP servers and the API follow redirects to such an address too, with another header
    || (metadataOf([{ url } as Sent]).length > 0 && headers['accept'] === 'application/json')
    || (url.includes('rollcall-missing-page-check') && ['application/json', undefined].includes(headers['accept'])));
  const hostsOf = (sent: Sent[]) => new Set(sent.map(({ url }) => new URL(url).hostname.replace(/^www\./, '')));
  const many = (over: Record<string, Canned>): Record<string, Canned> => {
    const names = [1, 2, 3].map((n) => `https://m${n}.a.test/mcp`);
    return {
      ...Object.fromEntries(names.map((url) => [url, gate(`Bearer resource_metadata="https://a.test/named${RESOURCE}"`)])), [POPPY]: poppyWith(...names),
      '/': { status: 401, headers: { 'www-authenticate': `Bearer resource_metadata="https://a.test/home${RESOURCE}"` } },
      '/openapi.json': api({ o: oauth2(IDP), ...Object.fromEntries(['x', 'y', 'z'].map((name) =>
        [name, { type: 'openIdConnect', openIdConnectUrl: `https://${name}.test/t${OPENID}` }])) }), ...over,
    };
  };

  it('keep to 24 documents, 40 requests and 3 other hosts on a site that names all it can', async () => {
    const sent = spent(await all(many({})));
    expect(sent.length).toBeGreaterThan(10);
    expect(sent.length).toBeLessThanOrEqual(24);
    expect(hostsOf(sent)).toEqual(new Set(['a.test', 'm1.a.test', 'm2.a.test', 'm3.a.test']));
  });

  it('keep to the same numbers when every document redirects again and again', async () => {
    let step = 0;
    const deeper: Canned = () => ({ to: `/${step += 1}${RESOURCE}` });
    const { sent, verdicts } = await run(many({ '/auth.md': { to: '/1/auth.md' }, '/1/auth.md': { to: 'https://a.test/2/auth.md' } }), {
      rest: deeper,
    });
    expect(spent(sent)).toHaveLength(40);
    expect(hostsOf(spent(sent)).size).toBeLessThanOrEqual(4);
    expect(verdicts).not.toContain('fail');
  });

  it('ask no fourth host, by a name or a redirect, and do not fail for it', async () => {
    const names = ['b', 'c', 'd'].map((name) => `https://${name}.test`);
    const files = {
      [RESOURCE]: resource(SITE, ...names), [`${names[0]}${SERVER}`]: { to: `https://e.test${SERVER}` },
      ...Object.fromEntries(names.slice(1).map((name) => [`${name}${SERVER}`, { to: `https://www.${new URL(name).host}${SERVER}` }])),
      ...Object.fromEntries(names.slice(1).map((name) => [`https://www.${new URL(name).host}${SERVER}`, metadata(name)])),
    };
    const { sent, verdicts } = await run(files, {}, RULES.slice(0, 3));
    expect(hostsOf(sent)).toEqual(new Set(['a.test', 'b.test', 'c.test', 'd.test']));
    expect(verdicts).not.toContain('fail');
  });

  it.each([...RULES, 'mcp-server-card', 'agent-task-access', 'openapi-published'])(
    '%s alone does not follow a site that sends every address to the start of a sign-in', async (rule) => {
      const start = `${endpointsOf(IDP)['authorization_endpoint']}?client_id=1&response_type=code`;
      for (const rest of [{ to: start }, { status: 307, headers: { location: start } }]) {
        const { sent, verdicts } = await run({ '/': { body: '<!doctype html>', type: 'text/html' } }, { rest }, [rule]);
        expect(sent.length).toBeGreaterThan(1);
        expect(sent.filter(({ url }) => new URL(url).host !== 'a.test')).toEqual([]);
        expect(verdicts).toEqual(['skip']);
      }
    });

  it('do not ask a server whose name leads to a private network, and do not fail for it', async () => {
    const { sent, verdicts } = await run({ [RESOURCE]: resource(SITE, 'https://auth.b.test') }, { addresses: { 'auth.b.test': ['10.0.0.1'] } }, RULES.slice(0, 3));
    expect(sent.filter(({ url }) => url.includes('b.test'))).toEqual([]);
    expect(verdicts).not.toContain('fail');
    expect(verdicts).not.toContain('error');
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
