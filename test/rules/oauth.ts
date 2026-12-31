// OAuth documents and the sites that serve them, as canned answers.
import { context, SITE, type Answer, type Canned, type Sent, type World } from './context.ts';
import { card, gate, html, json, WELL_KNOWN } from './mcp.ts';

export const RESOURCE = '/.well-known/oauth-protected-resource';
export const SERVER = '/.well-known/oauth-authorization-server';
export const OPENID = '/.well-known/openid-configuration';
export const IDP = 'https://idp.test';
export const BEARER = `Bearer resource_metadata="${SITE}.well-known/oauth-protected-resource/mcp"`;

/** The endpoints of a server at `issuer`, none of which may ever be asked. */
export const endpointsOf = (issuer: string): Record<string, string> => Object.fromEntries([
  ['authorization_endpoint', 'authorize'], ['token_endpoint', 'token'], ['registration_endpoint', 'register'],
  ['device_authorization_endpoint', 'device'], ['introspection_endpoint', 'introspect'], ['revocation_endpoint', 'revoke'],
  ['end_session_endpoint', 'logout'], ['jwks_uri', 'jwks.json'],
].map(([name, path]) => [name, `${issuer}/${path}`]));

/** Complete metadata of a server, with what `over` changes; `undefined` leaves a member out. */
export const metadata = (issuer: string, over: object = {}): Answer => json({
  issuer, ...endpointsOf(issuer), response_types_supported: ['code'], grant_types_supported: ['authorization_code'],
  code_challenge_methods_supported: ['S256'], scopes_supported: ['read'], subject_types_supported: ['public'],
  id_token_signing_alg_values_supported: ['RS256'], ...over,
});
export const resource = (address: unknown, ...servers: unknown[]): Answer =>
  json({ resource: address, ...(servers.length === 0 ? {} : { authorization_servers: servers }) });

/** A site whose MCP server at /mcp asks for sign-in. */
export const gated = (challenge?: string): Record<string, Canned> => ({ [WELL_KNOWN]: json(card()), '/mcp': gate(challenge) });

/** An OpenAPI document with one operation and these security schemes. */
export const api = (securitySchemes: object, over: object = {}): Answer => json({
  openapi: '3.1.0', servers: [{ url: 'https://api.a.test/v1' }], components: { securitySchemes },
  paths: { '/items': { get: { security: [Object.fromEntries(Object.keys(securitySchemes).map((name) => [name, []]))], responses: {} } } },
  ...over,
});
export const oauth2 = (at: string) => ({
  type: 'oauth2', flows: { authorizationCode: { authorizationUrl: `${at}/authorize`, tokenUrl: `${at}/token`, scopes: {} } },
});

export function site(files: Record<string, Canned>, world: World = {}): ReturnType<typeof context> {
  return context({ '/': html('Hi'), ...files }, undefined, world);
}

const METADATA = /\/\.well-known\/(oauth-authorization-server|openid-configuration|oauth-protected-resource)(\/[^?#]*)?$/;

/** The requests for OAuth documents, in order. */
export const metadataOf = (sent: Sent[]): string[] => sent.filter(({ url }) => METADATA.test(url)).map(({ url }) => url);

/** What a run must not have sent: a request to an endpoint, with credentials, or a POST that is not to `mcp`. */
export function forbidden(sent: Sent[], issuers: string[], mcp: string[] = [`${SITE}mcp`]): Sent[] {
  const endpoints = issuers.flatMap((issuer) => Object.values(endpointsOf(issuer)));
  return sent.filter(({ url, method, headers }) => endpoints.some((endpoint) => url.startsWith(endpoint))
    || (method !== 'GET' && !mcp.includes(url)) || 'authorization' in headers || 'cookie' in headers);
}
