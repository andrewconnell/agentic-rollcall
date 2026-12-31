import { describe, expect, it } from 'vitest';
import { judge, SITE, type Answer, type Canned, type World } from './context.ts';
import { html, json, POPPY } from './mcp.ts';
import { api, IDP, metadata, oauth2, OPENID, RESOURCE, resource, SERVER } from './oauth.ts';

const run = (files: Record<string, Canned>, world: World = {}) =>
  judge('oauth-chain-complete', { '/': html('Hi'), ...files }, undefined, undefined, world);
const NAMED = { [RESOURCE]: resource(SITE, IDP) };
const one = (answer: Answer) => run({ ...NAMED, [`${IDP}${SERVER}`]: answer });
const AT = `${IDP}${SERVER}`;
const FULL = `${AT} has token_endpoint, authorization_endpoint, S256 and scopes, for the grant type authorization_code`;

describe('oauth-chain-complete', () => {
  it('passes a server with every part', async () => {
    await expect(one(metadata(IDP))).resolves.toEqual({ status: 'pass', message: FULL });
    const second = 'https://b.test';
    await expect(run({ [RESOURCE]: resource(SITE, IDP, second), [AT]: metadata(IDP), [`${second}${OPENID}`]: metadata(second) })).resolves
      .toEqual({ status: 'pass', message: FULL });
  });

  it('takes the scopes of the resource document', async () => {
    const document = json({ resource: SITE, authorization_servers: [IDP], scopes_supported: ['read'] });
    await expect(run({ [RESOURCE]: document, [AT]: metadata(IDP, { scopes_supported: undefined }) })).resolves.toHaveProperty('status', 'pass');
  });

  it('wants no authorization endpoint and no S256 of a server without the code grant', async () => {
    const over = { grant_types_supported: ['client_credentials'], authorization_endpoint: undefined, code_challenge_methods_supported: undefined };
    await expect(one(metadata(IDP, over))).resolves
      .toEqual({ status: 'pass', message: `${AT} has token_endpoint and scopes, for the grant type client_credentials` });
    const several = ['urn:ietf:params:oauth:grant-type:device_code', 'client_credentials', 5];
    await expect(one(metadata(IDP, { ...over, grant_types_supported: several }))).resolves
      .toHaveProperty('message', `${AT} has token_endpoint and scopes, for the grant types ${several[0]}, client_credentials`);
    await expect(one(metadata(IDP, { grant_types_supported: undefined }))).resolves
      .toHaveProperty('message', `${AT} has token_endpoint, authorization_endpoint, S256 and scopes, for the grant types that hold when none is listed`);
    await expect(one(metadata(IDP, { grant_types_supported: [] }))).resolves
      .toHaveProperty('message', `${AT} has token_endpoint and scopes, for an empty list of grant types`);
  });

  it('warns without S256 or scopes, for another issuer, and for an address that is not https', async () => {
    for (const methods of [undefined, ['plain'], 'S256']) {
      await expect(one(metadata(IDP, { code_challenge_methods_supported: methods, grant_types_supported: undefined }))).resolves
        .toEqual({ status: 'warn', message: `${AT} does not say that it takes S256` });
    }
    for (const scopes of [undefined, [], [5]]) {
      await expect(one(metadata(IDP, { scopes_supported: scopes }))).resolves.toEqual({ status: 'warn', message: `${AT} lists no scopes` });
    }
    await expect(one(metadata(IDP, { issuer: SITE }))).resolves
      .toEqual({ status: 'warn', message: `${AT} names the issuer ${SITE}, not ${IDP}` });
    await expect(one(metadata(IDP, { token_endpoint: 'http://idp.test/token' }))).resolves
      .toEqual({ status: 'warn', message: `${AT} has a value of token_endpoint that is not https` });
  });

  it('fails without metadata or an endpoint', async () => {
    await expect(run(NAMED)).resolves.toEqual({ status: 'fail', message: `no metadata of ${IDP}, which ${SITE}.well-known/oauth-protected-resource names: ${AT} answered 404` });
    await expect(one(metadata(IDP, { token_endpoint: undefined }))).resolves.toEqual({ status: 'fail', message: `${AT} lacks token_endpoint` });
    await expect(one(metadata(IDP, { authorization_endpoint: 5 }))).resolves.toEqual({ status: 'fail', message: `${AT} lacks authorization_endpoint` });
    for (const rest of [html('Hi'), json({ ok: true }), json({ issuer: 'x' })]) await expect(run(NAMED, { rest })).resolves.toHaveProperty('status', 'fail');
  });

  it('gives the worst verdict of several servers', async () => {
    const b = 'https://b.test';
    const both = (second: Canned) => run({ [RESOURCE]: resource(SITE, IDP, b), [AT]: metadata(IDP), [`${b}${SERVER}`]: second });
    await expect(both({ status: 404 })).resolves.toHaveProperty('status', 'fail');
    await expect(both({ status: 503 })).rejects.toThrow('503');
    await expect(both({ status: 403 })).resolves.toMatchObject({ status: 'pass', message: FULL });
    await expect(run({ [RESOURCE]: resource(SITE, IDP, b), [`${b}${SERVER}`]: { status: 503 } })).resolves.toHaveProperty('status', 'fail');
  });

  it('judges a server that is known by its endpoints only when it has metadata', async () => {
    const document = { '/openapi.json': api({ o: oauth2(IDP) }) };
    await expect(run({ ...document, [AT]: metadata(IDP, { issuer: `${IDP}/t` }) })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ ...document, [AT]: metadata(IDP, { token_endpoint: undefined }) })).resolves
      .toEqual({ status: 'warn', message: `${AT} lacks token_endpoint` });
    await expect(run(document)).resolves.toMatchObject({ status: 'skip', message: `no authorization server could be judged: ${AT} answered 404` });
  });

  it('skips a server that was not asked, and a site that names none', async () => {
    await expect(run({ [RESOURCE]: resource(SITE, `${IDP}/{tenant}`) })).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining('was not asked') as string,
    });
    const none = { status: 'skip', message: 'the site names no authorization server that may be asked' };
    const sites: Array<Record<string, Canned>> = [
      {}, { [SERVER]: metadata('https://a.test') }, { [RESOURCE]: resource(SITE, 'http://10.0.0.1') },
    ];
    for (const files of sites) {
      await expect(run(files)).resolves.toEqual(none);
    }
    for (const rest of [html('Hi'), json({ ok: true }), json({ issuer: 'x' })]) await expect(run({}, { rest })).resolves.toEqual(none);
  });

  it('gives no verdict on absence when something could not be read', async () => {
    await expect(run({ [RESOURCE]: { status: 503 } })).rejects.toThrow('503');
    await expect(run({ ...NAMED, [POPPY]: { status: 500 } })).rejects.toThrow('500');
    await expect(run({ ...NAMED, [POPPY]: { status: 500 }, [AT]: metadata(IDP) })).resolves.toHaveProperty('status', 'pass');
  });
});
