import { describe, expect, it } from 'vitest';
import { judge, SITE, type Canned, type World } from './context.ts';
import { gate, html, json, POPPY } from './mcp.ts';
import { api, endpointsOf, IDP, metadata, oauth2, OPENID, RESOURCE, resource, SERVER } from './oauth.ts';

const run = (files: Record<string, Canned>, world: World = {}) =>
  judge('oauth-server-metadata', { '/': html('Hi'), ...files }, undefined, undefined, world);
const ROOT = 'https://a.test';
const AT = `${ROOT}${SERVER}`;
const OWN = 'https://auth.a.test';
const NONE = { status: 'skip', message: 'the site serves no OAuth metadata and names no authorization server of its own' };

describe('oauth-server-metadata', () => {
  it('passes complete metadata of the site, at either address', async () => {
    await expect(run({ [SERVER]: metadata(ROOT) })).resolves.toEqual({ status: 'pass', message: `${AT} is complete metadata of ${ROOT}` });
    await expect(run({ [OPENID]: metadata(SITE) })).resolves.toHaveProperty('status', 'pass');
  });

  it('passes a server of its own on a subdomain, without metadata at the site', async () => {
    await expect(run({ [RESOURCE]: resource(SITE, OWN), [`${OWN}${SERVER}`]: metadata(OWN) })).resolves
      .toEqual({ status: 'pass', message: `${OWN}${SERVER} is complete metadata of ${OWN}` });
  });

  it('passes the metadata of the host that the site redirects to', async () => {
    const www = 'https://www.a.test';
    await expect(run({ [SERVER]: { to: `${www}${SERVER}` }, [`${www}${SERVER}`]: metadata(www) })).resolves.toHaveProperty('status', 'pass');
  });

  it('asks only for the members that the grant types need', async () => {
    const without = { authorization_endpoint: undefined, response_types_supported: undefined };
    await expect(run({ [SERVER]: metadata(ROOT, { ...without, grant_types_supported: ['client_credentials'] }) })).resolves
      .toHaveProperty('status', 'pass');
    await expect(run({ [SERVER]: metadata(ROOT, { token_endpoint: undefined, grant_types_supported: ['implicit'] }) })).resolves
      .toHaveProperty('status', 'pass');
    await expect(run({ [SERVER]: metadata(ROOT, { ...without, token_endpoint: '', grant_types_supported: undefined }) })).resolves
      .toEqual({ status: 'warn', message: `${AT} lacks token_endpoint, authorization_endpoint, response_types_supported` });
    await expect(run({ [SERVER]: metadata(ROOT, { token_endpoint: undefined, grant_types_supported: [] }) })).resolves
      .toEqual({ status: 'warn', message: `${AT} lacks token_endpoint` });
  });

  it('asks for the members of OpenID Connect only at its address', async () => {
    const over = { jwks_uri: undefined, subject_types_supported: undefined, id_token_signing_alg_values_supported: [] };
    await expect(run({ [SERVER]: metadata(ROOT, over) })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ [OPENID]: metadata(ROOT, over) })).resolves.toEqual({
      status: 'warn', message: `${ROOT}${OPENID} lacks subject_types_supported, id_token_signing_alg_values_supported, jwks_uri`,
    });
  });

  it('warns about another issuer and about an address that is not https', async () => {
    await expect(run({ [SERVER]: metadata(ROOT, { issuer: IDP }) })).resolves
      .toEqual({ status: 'warn', message: `${AT} names the issuer ${IDP}, not ${ROOT}` });
    await expect(run({ [SERVER]: metadata(ROOT, { issuer: 'http://a.test', registration_endpoint: '/register' }) })).resolves
      .toEqual({ status: 'warn', message: `${AT} names the issuer http://a.test, not ${ROOT}; has a value of issuer that is not https` });
  });

  it('lets a local site use http', async () => {
    const local = 'http://localhost:3000';
    await expect(judge('oauth-server-metadata', { [`${local}/`]: html('Hi'), [`${local}${SERVER}`]: metadata(local) }, `${local}/`)).resolves
      .toHaveProperty('status', 'pass');
  });

  it('fails when a server of its own has none, and neither has the site', async () => {
    await expect(run({ [RESOURCE]: resource(SITE, OWN) })).resolves
      .toEqual({ status: 'fail', message: `no metadata of ${OWN}: ${OWN}${SERVER} answered 404` });
    await expect(run({ [RESOURCE]: resource(SITE, SITE) })).resolves.toHaveProperty('status', 'fail');
  });

  it('warns when one server has it and another has not', async () => {
    await expect(run({ [RESOURCE]: resource(SITE, OWN), [SERVER]: metadata(ROOT) })).resolves
      .toEqual({ status: 'warn', message: `no metadata of ${OWN}: ${OWN}${SERVER} answered 404` });
  });

  it('only warns when the server is known by its endpoints alone', async () => {
    await expect(run({ '/openapi.json': api({ o: oauth2(OWN) }) })).resolves
      .toEqual({ status: 'warn', message: `no metadata at ${OWN}, where the OpenAPI document has an OAuth endpoint: ${OWN}${SERVER} answered 404` });
  });

  it('skips a server that was not asked, or refuses the scanner', async () => {
    await expect(run({ [RESOURCE]: resource(SITE, `${OWN}/oauth/authorize`) })).resolves.toMatchObject({
      status: 'skip', message: expect.stringMatching(/^no metadata could be judged: .* was not asked: /) as string,
    });
    await expect(run({ [RESOURCE]: resource(SITE, OWN), [`${OWN}${SERVER}`]: { status: 403 } })).resolves
      .toEqual({ status: 'skip', message: `no metadata could be judged: ${OWN}${SERVER} answered 403` });
  });

  it('does not fail an own server whose metadata a hosted provider has', async () => {
    const files = { [RESOURCE]: resource(SITE, OWN), [`${OWN}${SERVER}`]: { to: `${IDP}${SERVER}` } };
    await expect(run({ ...files, [`${IDP}${SERVER}`]: metadata(IDP) })).resolves
      .toEqual({ status: 'warn', message: `${OWN}${SERVER} names the issuer ${IDP}, not ${OWN}` });
    await expect(run({ ...files, [`${OWN}${SERVER}`]: { to: `${IDP}/metadata` } })).resolves
      .toEqual({ status: 'skip', message: `no metadata could be judged: ${OWN}${SERVER} redirects to ${IDP}/metadata, which was not followed` });
  });

  it('skips a site without a server of its own', async () => {
    const sites: Array<Record<string, Canned>> = [
      {}, { '/': html('<form action="/login"><input type="password"></form>') }, { [RESOURCE]: resource(SITE, IDP) },
      { '/': html('<a href="/login">Log in</a>') },
    ];
    for (const files of sites) await expect(run(files)).resolves.toEqual(NONE);
    for (const rest of [html('Hi'), json({ ok: true }), json({ issuer: 'x' })]) await expect(run({}, { rest })).resolves.toEqual(NONE);
  });

  it('gives no verdict when a server fails, or on absence when a file could not be read', async () => {
    await expect(run({ [SERVER]: { status: 503 } })).rejects.toThrow('503');
    await expect(run({ [RESOURCE]: resource(SITE, OWN), [`${OWN}${SERVER}`]: { status: 429 } })).rejects.toThrow('429');
    await expect(run({ [POPPY]: { status: 500 } })).rejects.toThrow('500');
    await expect(run({ [POPPY]: { status: 500 }, [RESOURCE]: resource(SITE, OWN) })).rejects.toThrow('500');
    await expect(run({ [POPPY]: { status: 500 }, [SERVER]: metadata(ROOT) })).resolves.toHaveProperty('status', 'pass');
  });

  it('does not ask an endpoint that holds another answer', async () => {
    const files = Object.fromEntries(Object.values(endpointsOf(ROOT)).map((url) => [url, gate()]));
    await expect(run({ ...files, [SERVER]: metadata(ROOT) })).resolves.toHaveProperty('status', 'pass');
  });
});
