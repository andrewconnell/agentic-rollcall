import { describe, expect, it } from 'vitest';
import { authFile, metadataUrls, sameAddress, serverMetadata, signIn } from '../../src/own/oauth.ts';
import { HUGE, SITE, type Canned, type World } from '../rules/context.ts';
import { card, catalog, CATALOG, current, gate, html, json, POPPY, poppyWith, postsOf, WELL_KNOWN } from '../rules/mcp.ts';
import {
  api, BEARER, forbidden, gated, IDP, metadata, metadataOf, oauth2, OPENID, RESOURCE, resource, SERVER, site,
} from '../rules/oauth.ts';

const survey = async (files: Record<string, Canned>, world: World = {}) => {
  const { ctx, sent } = site(files, world);
  const found = await signIn(ctx);
  return { ...found, sent, metadata: metadataOf(sent) };
};
const at = async (issuer: string, files: Record<string, Canned>, world: World = {}) => {
  const { ctx, asked } = site(files, world);
  return { found: await serverMetadata(ctx, issuer), asked };
};

describe('metadataUrls', () => {
  it('gives the two places of an issuer without a path', () => {
    const urls = [`${IDP}${SERVER}`, `${IDP}${OPENID}`];
    expect(metadataUrls(IDP)).toEqual(urls);
    expect(metadataUrls(`${IDP}/`)).toEqual(urls);
  });

  it('gives the three places of an issuer with a path', () => {
    const urls = [`${IDP}${SERVER}/t/1`, `${IDP}${OPENID}/t/1`, `${IDP}/t/1${OPENID}`];
    expect(metadataUrls(`${IDP}/t/1`)).toEqual(urls);
    expect(metadataUrls(`${IDP}/t/1/`)).toEqual(urls);
  });
});

describe('sameAddress', () => {
  it.each([
    ['https://a.test', 'https://a.test/', true], ['https://a.test/mcp/', 'https://a.test/mcp', true],
    ['https://A.test:443/', 'https://a.test', true], ['http://a.test', 'https://a.test', false],
    ['https://a.test/mcp', 'https://a.test', false], ['https://a.test/?a', 'https://a.test/', false],
    ['https://a.test:8443', 'https://a.test', false], ['nothing', 'nothing', false],
  ])('%s and %s: %s', (a, b, same) => expect(sameAddress(a, b)).toBe(same));
});

describe('serverMetadata', () => {
  it('takes the first place that has metadata', async () => {
    const first = await at(IDP, { [`${IDP}${SERVER}`]: metadata(IDP) });
    expect(first.found).toMatchObject({ url: `${IDP}${SERVER}`, value: { issuer: IDP } });
    expect(first.asked).toEqual([`${IDP}${SERVER}`]);
    const second = await at(IDP, { [`${IDP}${OPENID}`]: metadata(IDP) });
    expect(second.found).toMatchObject({ url: `${IDP}${OPENID}` });
  });

  it('prefers metadata that names the issuer to an earlier one that does not', async () => {
    const tenant = `${IDP}/t`;
    const { found } = await at(tenant, { [`${IDP}${SERVER}/t`]: metadata(IDP), [`${tenant}${OPENID}`]: metadata(tenant) });
    expect(found).toMatchObject({ url: `${tenant}${OPENID}` });
    const other = await at(tenant, { [`${IDP}${SERVER}/t`]: metadata(IDP) });
    expect(other.found).toMatchObject({ value: { issuer: IDP } });
  });

  it.each<[string, Canned]>([
    ['a web page', html('hi')], ['any JSON', json({ ok: true })], ['a list', json([])], ['an issuer that is no text', json({ issuer: 5 })],
  ])('takes %s at every address for none', async (_, rest) => {
    const { found, asked } = await at(IDP, {}, { rest });
    expect(found).toMatchObject({ none: expect.stringContaining(`${IDP}${SERVER}`) as string, sure: true });
    expect(asked).toHaveLength(2);
  });

  it('is not sure of a server that refuses the scanner', async () => {
    await expect(at(IDP, { [`${IDP}${SERVER}`]: { status: 403 } })).resolves
      .toMatchObject({ found: { none: `${IDP}${SERVER} answered 403`, sure: false } });
  });

  it('throws for a busy or failing server, unless the other place has it', async () => {
    for (const answer of [{ status: 503 }, { status: 429 }, HUGE, new Error('reset')]) {
      await expect(at(IDP, { [`${IDP}${SERVER}`]: answer })).rejects.toThrow();
      await expect(at(IDP, { [`${IDP}${SERVER}`]: answer, [`${IDP}${OPENID}`]: metadata(IDP) })).resolves
        .toMatchObject({ found: { url: `${IDP}${OPENID}` } });
    }
  });

  it.each([
    `${IDP}/t?a=1`, `${IDP}/t#a`, `${IDP}/cart/add`, `${IDP}/oauth/authorize`, `${IDP}/{tenant}/v2.0`, `${IDP}/a%252525zz`,
    'http://10.0.0.1/', 'https://user:pw@idp.test/', 'ftp://idp.test', 'x',
  ])('does not ask for the issuer %s', async (issuer) => {
    const { found, asked } = await at(issuer, {});
    expect(found).toMatchObject({ none: expect.stringContaining('was not asked') as string, sure: false });
    expect(asked).toEqual([]);
  });

  it.each(['/oauth2/default', '/auth/realms/shop', '/api/auth', '/login/oauth'])('asks for an issuer at the usual path %s', async (path) => {
    const issuer = IDP + path;
    await expect(at(issuer, { [`${issuer}${OPENID}`]: metadata(issuer) })).resolves.toMatchObject({ found: { url: `${issuer}${OPENID}` } });
  });

  it('follows a redirect only to another metadata address of the same host or the site', async () => {
    const www = 'https://www.idp.test';
    const moved = await at(IDP, { [`${IDP}${SERVER}`]: { to: `${www}${SERVER}` }, [`${www}${SERVER}`]: metadata(www) });
    expect(moved.found).toMatchObject({ url: `${IDP}${SERVER}`, finalUrl: `${www}${SERVER}` });
    const own = await at(SITE, { [SERVER]: { to: `https://auth.a.test${OPENID}` }, [`https://auth.a.test${OPENID}`]: metadata('https://auth.a.test') });
    expect(own.found).toMatchObject({ finalUrl: `https://auth.a.test${OPENID}` });
    for (const to of [
      `${IDP}/authorize?client_id=1`, `${IDP}/token`, `https://other.test${SERVER}`, `http://127.0.0.1${SERVER}`, `${IDP}${SERVER}?a=1`, 'https://',
    ]) {
      const { found, asked } = await at(IDP, { [`${IDP}${SERVER}`]: { to } });
      expect(found).toMatchObject({ none: `${IDP}${SERVER} answered 302`, sure: true });
      expect(asked).toEqual([`${IDP}${SERVER}`, `${IDP}${OPENID}`]);
    }
  });

  it('gives up on a chain of redirects', async () => {
    const www = `https://www.idp.test${SERVER}`;
    const { found, asked } = await at(IDP, {
      [`${IDP}${SERVER}`]: { to: `${SERVER}/` }, [`${IDP}${SERVER}/`]: { to: www }, [www]: { to: `${www}/` }, [`${www}/`]: metadata(IDP),
    });
    expect(found).toMatchObject({ none: `${IDP}${SERVER} answered 302` });
    expect(asked).toHaveLength(4);
  });
});

describe('signIn: resources', () => {
  it('finds nothing on a site with no more than a sign-in form', async () => {
    const found = await survey({ '/': html('<form action="/login"><input type="password"></form>') });
    expect(found).toMatchObject({ resources: [], documents: [], lacking: [], issuers: [], accounts: null, failed: null });
  });

  it('takes an MCP server that asks for sign-in, and its challenge', async () => {
    const found = await survey({ ...gated(BEARER), [`${RESOURCE}/mcp`]: resource(`${SITE}mcp`, IDP) });
    expect(found.resources).toEqual([{ address: `${SITE}mcp`, why: 'the MCP server asks for sign-in' }]);
    expect(found.accounts).toBe(`${SITE}mcp asks for sign-in`);
    expect(found.documents).toMatchObject([{ asked: `${SITE}mcp`, url: `${SITE}.well-known/oauth-protected-resource/mcp` }]);
    expect(found.issuers).toEqual([{
      issuer: IDP, own: false, guessed: false, from: `${SITE}.well-known/oauth-protected-resource/mcp`,
    }]);
  });

  it('takes no open server, nor one behind another way to sign in, but counts that as a sign of accounts', async () => {
    const open = await survey({ [POPPY]: poppyWith('/mcp'), '/mcp': current() });
    expect(open).toMatchObject({ resources: [], accounts: null, addresses: [`${SITE}mcp`] });
    const basic = await survey(gated('Basic realm="x"'));
    expect(basic).toMatchObject({ resources: [], accounts: `${SITE}mcp asks for sign-in` });
  });

  it('does not ask a server of the retired transport', async () => {
    const found = await survey({ [WELL_KNOWN]: json(card({ remotes: [{ type: 'sse', url: '/mcp' }] })), '/mcp': gate('Bearer') });
    expect(found).toMatchObject({ resources: [], accounts: null });
    expect(postsOf(found.sent)).toEqual([]);
  });

  it('takes the site itself when its home page asks for a token', async () => {
    const answer = (challenge: string) => ({ '/': { status: 401, headers: { 'www-authenticate': challenge } }, [RESOURCE]: resource(SITE) });
    const found = await survey(answer('Bearer'));
    expect(found.resources).toEqual([{ address: 'https://a.test', why: 'the home page asks for a token' }]);
    expect(found.accounts).toBe(`${SITE} asks for sign-in`);
    expect(found.lacking).toEqual([]);
    await expect(survey(answer('Basic'))).resolves.toMatchObject({ resources: [], accounts: `${SITE} asks for sign-in` });
    await expect(survey({ '/': { status: 401 } })).resolves.toMatchObject({ resources: [], accounts: null });
  });

  it('takes the API when an operation needs an OAuth token', async () => {
    const found = await survey({ '/openapi.json': api({ o: oauth2(IDP) }) });
    expect(found.resources).toEqual([{ address: 'https://api.a.test/v1', why: 'the OpenAPI document asks for a token' }]);
    expect(found.accounts).toBe(`${SITE}openapi.json describes the sign-in "o"`);
    expect(found.lacking).toEqual([{
      address: 'https://api.a.test/v1', why: `https://api.a.test${RESOURCE}/v1 answered 404`, sure: true,
    }]);
    const openId = await survey({ '/openapi.json': api({ o: { type: 'openIdConnect', openIdConnectUrl: `${IDP}${OPENID}` } }) });
    expect(openId.resources).toHaveLength(1);
  });

  it('takes no API whose operations are open, need a key, or have no address', async () => {
    const all = { o: oauth2(IDP), k: { type: 'apiKey', in: 'header', name: 'x' } };
    const paths = (security: unknown) => ({ paths: { '/items': { get: { security, responses: {} } } } });
    for (const over of [paths([]), paths([{ k: [] }]), paths('x'), paths([5, { gone: [] }]), { servers: [{ url: 'http://localhost:3000' }] }]) {
      const found = await survey({ '/openapi.json': api(all, over) });
      expect(found.resources).toEqual([]);
      expect(found.accounts).toContain('"o"');
    }
    await expect(survey({ '/openapi.json': json({ openapi: '3.1.0', paths: {} }) })).resolves.toMatchObject({ resources: [], accounts: null });
    await expect(survey({ '/openapi.json': api({ o: 5, p: {} }) })).resolves.toMatchObject({ resources: [], accounts: null });
  });

  it('takes the security that holds for the whole document, also of Swagger 2.0', async () => {
    const { flows: { authorizationCode } } = oauth2(IDP);
    const found = await survey({ '/swagger.json': json({
      swagger: '2.0', host: 'api.a.test', basePath: '/v1', security: [{ o: [] }], paths: { '/items': { get: {} } },
      securityDefinitions: { o: { type: 'oauth2', flow: 'accessCode', ...authorizationCode } },
    }) });
    expect(found.resources).toHaveLength(1);
    expect(found.issuers).toMatchObject([{ issuer: IDP, guessed: true }]);
  });
});

describe('signIn: documents', () => {
  it('looks for the document of the site at its root alone', async () => {
    const found = await survey({ [RESOURCE]: resource(SITE) });
    expect(found.documents).toMatchObject([{ asked: 'https://a.test', url: `${SITE}.well-known/oauth-protected-resource` }]);
    expect(found.metadata).toEqual([`${SITE}.well-known/oauth-protected-resource`]);
  });

  it('looks behind the path and then at the root for a resource', async () => {
    const found = await survey({ ...gated('Bearer'), [RESOURCE]: resource(`${SITE}mcp`) });
    expect(found.metadata.sort()).toEqual([`${SITE}.well-known/oauth-protected-resource`, `${SITE}.well-known/oauth-protected-resource/mcp`]);
    expect(found.documents.map(({ asked }) => asked)).toEqual(['https://a.test', `${SITE}mcp`]);
  });

  it('asks the address of the challenge first, with or without quotes', async () => {
    const own = `https://meta.a.test${RESOURCE}/x`;
    for (const challenge of [`Bearer realm="m", resource_metadata="${own}"`, `Bearer resource_metadata=${own}, scope=a`]) {
      const found = await survey({ ...gated(challenge), [own]: resource(`${SITE}mcp`) });
      expect(found.documents).toMatchObject([{ asked: `${SITE}mcp`, url: own }]);
      expect(found.metadata).not.toContain(`${SITE}.well-known/oauth-protected-resource/mcp`);
    }
  });

  it.each([
    `https://other.test${RESOURCE}`, 'https://a.test/authorize', `http://10.0.0.1${RESOURCE}`, `https://a.test${RESOURCE}/mcp?x=1`,
    `https://a.test${RESOURCE}/logout`, 'x',
  ])('does not ask the address %s of a challenge, and is then not sure', async (address) => {
    const found = await survey(gated(`Bearer resource_metadata="${address}"`));
    expect(found.sent.map(({ url }) => url)).not.toContain(address);
    expect(found.lacking).toMatchObject([{ address: `${SITE}mcp`, sure: false }]);
    expect(found.lacking[0]!.why).toMatch(/^.* was not asked: /);
  });

  it('does not look on another host for the document of a server there', async () => {
    const found = await survey({ [CATALOG]: catalog({ data: { name: 'x', url: 'https://mcp.test/mcp' }, url: undefined }), 'https://mcp.test/mcp': gate('Bearer') });
    expect(found.resources).toMatchObject([{ address: 'https://mcp.test/mcp' }]);
    expect(found.lacking).toEqual([]);
    expect(found.metadata.filter((url) => url.startsWith('https://mcp.test'))).toEqual([]);
  });

  it('is not sure of a document that is refused', async () => {
    await expect(survey({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: { status: 403 } })).resolves
      .toMatchObject({ lacking: [{ why: `${SITE}.well-known/oauth-protected-resource/mcp answered 403`, sure: false }] });
  });

  it('takes a list of servers for a document, but not other JSON', async () => {
    await expect(survey({ [RESOURCE]: json({ authorization_servers: [] }) })).resolves.toMatchObject({ documents: [{}] });
    await expect(survey({ [RESOURCE]: json({ ok: true }) })).resolves.toMatchObject({ documents: [] });
  });

  it('keeps what could not be read', async () => {
    const down = await survey({ [RESOURCE]: { status: 503 } });
    expect(String(down.failed!.error)).toContain('503');
    const server = await survey({ [POPPY]: poppyWith('/mcp'), '/mcp': { status: 500 } });
    expect(String(server.failed!.error)).toContain('500');
    const both = await survey({ ...gated('Bearer'), [`${RESOURCE}/mcp`]: { status: 503 }, [RESOURCE]: { status: 503 } });
    expect(both.lacking).toEqual([{ address: `${SITE}mcp`, why: 'its document could not be read', sure: false }]);
    const home = await survey({ '/': new Error('reset') });
    expect(String(home.failed!.error)).toContain('reset');
  });
});

describe('signIn: issuers', () => {
  it('takes the servers of the documents, each once and at most 3, and leaves out those it may not ask', async () => {
    const found = await survey({ [RESOURCE]: resource(SITE, 'http://10.0.0.1', 5, 'x', 'https://auth.a.test/', 'https://auth.a.test', IDP, SITE, 'https://four.test') });
    expect(found.issuers.map(({ issuer, own }) => [issuer, own])).toEqual([['https://auth.a.test/', true], [IDP, false], [SITE, true]]);
    expect(found.sent.map(({ url }) => new URL(url).hostname)).not.toContain('10.0.0.1');
  });

  it('counts the host of a site with www. and its subdomains as own', async () => {
    const www = 'https://www.a.test/';
    const { ctx } = site({ [`${www}.well-known/oauth-protected-resource`]: resource(www, SITE, 'https://xa.test') }, { site: www });
    expect((await signIn(ctx)).issuers.map(({ own }) => own)).toEqual([true, false]);
  });

  it('takes those of the OpenAPI document, and tells a guess from a name', async () => {
    const found = await survey({ '/openapi.json': api({
      a: { type: 'openIdConnect', openIdConnectUrl: `${IDP}/t${OPENID}` },
      b: oauth2('https://b.test/oauth'), c: { type: 'openIdConnect', openIdConnectUrl: 'https://c.test/other' },
      d: { type: 'oauth2', flows: { implicit: 5, password: { tokenUrl: '/token' } } }, e: { type: 'oauth2' }, f: { type: 'openIdConnect' },
    }) });
    const from = `${SITE}openapi.json`;
    expect(found.issuers).toEqual([
      { issuer: `${IDP}/t`, own: false, guessed: false, from }, { issuer: 'https://b.test', own: false, guessed: true, from },
      { issuer: 'https://a.test', own: true, guessed: true, from },
    ]);
  });

  it('asks no endpoint, sends no credentials and no POST but the exchange with the MCP server', async () => {
    const { sent, issuers } = await survey({
      ...gated(BEARER), [`${RESOURCE}/mcp`]: resource(`${SITE}mcp`, IDP), '/openapi.json': api({ o: oauth2(IDP) }),
    });
    expect(issuers).toHaveLength(1);
    expect(forbidden(sent, [IDP])).toEqual([]);
    expect(sent.some(({ url }) => url.startsWith(IDP))).toBe(false);
  });
});

describe('authFile', () => {
  const read = async (files: Record<string, Canned>, address = `${SITE}auth.md`, world: World = {}) => {
    const { ctx, asked } = site(files, world);
    return { file: await authFile(ctx, address), asked };
  };
  const AUTH = { body: '# auth.md\nRegister here.', type: 'text/markdown' };

  it('reads a text file that is one of its own', async () => {
    await expect(read({ '/auth.md': AUTH })).resolves.toMatchObject({ file: { url: `${SITE}auth.md`, body: AUTH.body } });
    await expect(read({ '/auth.md': AUTH, '/rollcall-missing-page-check-7f3a9c': { status: 500 } })).resolves.toHaveProperty('file.body');
  });

  it.each<[string, Canned, string]>([
    ['none', { status: 404 }, 'answered 404'], ['a page', html('x'), 'is HTML, not a text file'],
    ['JSON', json({ ok: true }), 'is JSON, not a text file'], ['an empty file', { body: ' ' }, 'is empty'],
  ])('finds none in %s', async (_, answer, why) => {
    await expect(read({ '/auth.md': answer })).resolves.toMatchObject({ file: { none: `${SITE}auth.md ${why}`, sure: true } });
  });

  it('is not sure when it is refused, and throws when the server fails', async () => {
    await expect(read({ '/auth.md': { status: 403 } })).resolves.toMatchObject({ file: { sure: false } });
    await expect(read({ '/auth.md': { status: 503 } })).rejects.toThrow('503');
  });

  it('takes no text that every address has', async () => {
    await expect(read({}, undefined, { rest: { body: 'OK' } })).resolves
      .toMatchObject({ file: { none: `${SITE}auth.md answers as an address that does not exist` } });
  });

  it('follows a redirect to another file of the site, and to nothing else', async () => {
    const moved = await read({ '/auth.md': { to: 'https://www.a.test/docs/auth.md' }, 'https://www.a.test/docs/auth.md': AUTH });
    expect(moved.file).toMatchObject({ url: 'https://www.a.test/docs/auth.md' });
    for (const to of ['/oauth/authorize?client_id=1', '/login', 'https://other.test/auth.md', '/cart/add/auth.md', '/auth.md?a=1']) {
      const { file, asked } = await read({ '/auth.md': { to } });
      expect(file).toMatchObject({ none: `${SITE}auth.md answered 302` });
      expect(asked).toEqual([`${SITE}auth.md`]);
    }
  });

  it.each(['https://other.test/auth.md', `${SITE}register`, 'http://localhost/auth.md', `${SITE}logout/auth.md`])(
    'does not ask for %s', async (address) => {
      const { file, asked } = await read({}, address);
      expect(file).toMatchObject({ none: expect.stringContaining('was not asked') as string, sure: false });
      expect(asked).toEqual([]);
    });
});
