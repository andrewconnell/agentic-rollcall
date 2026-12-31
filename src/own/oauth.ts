// How a site lets an agent sign in: its protected-resource documents, the
// authorization servers that it names, their metadata, and auth.md. Only these
// documents are asked, with GET. An endpoint that one of them names is read as
// text and never asked, and no redirect leads a request to one.
import { isObject } from '../adapters/shared.ts';
import { bare, sameHostname } from './access.ts';
import { apiSite, notRead } from './api.ts';
import {
  cut, isHtml, jsonObjectOf, MISSING_PATH, perRun, readJson, requireAnswer, type Failed, type Finding,
  type SiteContext,
} from './check.ts';
import type { Fetched } from './fetcher.ts';
import { NotReadError, readHops } from './files.ts';
import { isPrivateHost, mayAsk } from './local.ts';
import { askMcp, mcpServers } from './mcp.ts';
import { resolveRef, securityOf, type OpenApi } from './openapi.ts';
import { refusalOf } from './refusal.ts';

const RESOURCE = '/.well-known/oauth-protected-resource';
const SERVER = '/.well-known/oauth-authorization-server';
const OPENID = '/.well-known/openid-configuration';

const ISSUERS = 3;         // authorization servers looked at
const LISTED = 50;         // entries read of a list in a document

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

// ---- Addresses ----

function plain(address: string): string | null {
  const url = URL.parse(address);
  return url === null ? null : `${url.protocol}//${url.host}${url.pathname.replace(/\/$/, '')}${url.search}${url.hash}`;
}

/** Whether two addresses are the same but for one closing slash. */
export function sameAddress(a: string, b: string): boolean {
  const address = plain(a);
  return address !== null && address === plain(b);
}

/** Whether `address` is `within` or a part of its path comes after it. */
export function leadsTo(within: string, address: string): boolean {
  const [outer, inner] = [plain(within), plain(address)];
  return outer !== null && inner !== null && (outer === inner || inner.startsWith(`${outer}/`));
}

/** True for the site's hostname without `www.`, or a subdomain of it. */
export function ownHost(ctx: SiteContext, { hostname }: URL): boolean {
  const site = bare(new URL(ctx.site).hostname);
  return bare(hostname) === site || hostname.endsWith(`.${site}`);
}

// the last part of a path, and what comes before it
const partsOf = ({ pathname }: URL): { folder: string; name: string } => {
  const end = pathname.lastIndexOf('/') + 1;
  return { folder: pathname.slice(0, end), name: pathname.slice(end) };
};

const pathOf = ({ pathname }: URL): string => pathname.replace(/\/$/, '');

/** Where the metadata of an issuer can be, in the order in which a client tries. */
export function metadataUrls(issuer: string): string[] {
  const url = new URL(issuer);
  const path = pathOf(url);
  const urls = [`${url.origin}${SERVER}${path}`, `${url.origin}${OPENID}${path}`];
  return path === '' ? urls : [...urls, `${url.origin}${path}${OPENID}`];
}

// ---- What may be asked ----

// a well-known segment of a server's metadata, or of a protected resource
const KNOWN = /\/\.well-known\/(?:(?:oauth-authorization-server|openid-configuration)|(oauth-protected-resource))(?=\/|$)/;
const MOST_LENGTH = 2_000;     // characters of an address

// The usual names of endpoints: neither an issuer nor a resource ends in one. Its words are not
// read otherwise, as an issuer can have any name, such as that of a policy for signing up.
const ENDPOINT = new RegExp(`/(?:${[
  'authorize', 'token', 'register', 'revoke', 'introspect', 'introspection', 'userinfo', 'device', 'device_code',
  'device_authorization', 'jwks', 'jwks\\.json', 'certs', 'par', 'logout', 'end_session',
].join('|')})/?$`, 'i');

type Refusal = (url: URL) => string | null;

const refusalOfMetadata: Refusal = ({ href, pathname }) => {
  if (href.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  if (/[?#]/.test(href)) return 'its address holds a query or a fragment';
  if (/%7b/i.test(pathname)) return 'its address holds a path template';
  if (!KNOWN.test(pathname)) return 'it is not a well-known address of OAuth metadata';
  return ENDPOINT.test(pathname.replace(KNOWN, '')) ? 'its address is that of an endpoint' : null;
};

const refusalOfText = (ctx: SiteContext): Refusal => (url) => {
  if (!ownHost(ctx, url)) return 'it is not on the site';
  const { folder, name } = partsOf(url);
  if (!/^[\w.-]+\.(?:md|markdown|txt)$/i.test(name)) return 'its address is not that of a text file';
  return refusalOf(new URL(url.origin + folder + url.search));
};

// ---- What a run may ask for these documents ----

const DOCUMENTS = 24;          // looked for
const REQUESTS = 40;           // in all: with redirects, and the address that no site has
const HOSTS = 3;               // beside that of the site; one with `www.` is the same

const SPENT = `Rollcall asks for at most ${DOCUMENTS} such documents and ${REQUESTS} such addresses in a run`;
const FULL = `Rollcall asks at most ${HOSTS} other hosts in a run for such documents`;

/** Counts what the checks of one run ask, whichever of them asks it. */
class Budget {
  readonly #asked = new Set<string>();
  readonly #documents = new Set<string>();
  readonly #hosts = new Set<string>();
  readonly #site: string;

  constructor(site: string) {
    this.#site = bare(new URL(site).hostname);
  }

  /** Why the host is one too many, or null when it is one of those that may be asked from now on. */
  host({ hostname }: URL): string | null {
    const host = bare(hostname);
    if (host === this.#site || this.#hosts.has(host)) return null;
    if (this.#hosts.size === HOSTS) return FULL;
    this.#hosts.add(host);
    return null;
  }

  /** Why the request may not be sent, or null when it may and is counted. An answer that is kept costs nothing. */
  request(url: URL, accept: string | undefined, isDocument: boolean): string | null {
    const key = `${accept ?? ''} ${url.href}`;
    const costs = !this.#asked.has(key);
    if (costs && this.#asked.size === REQUESTS) return SPENT;
    if (isDocument && !this.#documents.has(key) && this.#documents.size === DOCUMENTS) return SPENT;
    const full = this.host(url);
    if (full !== null) return full;
    this.#asked.add(key);
    if (isDocument) this.#documents.add(key);
    return null;
  }
}

const budgets = new WeakMap<SiteContext, Budget>();
function budgetOf(ctx: SiteContext): Budget {
  const budget = budgets.get(ctx) ?? new Budget(ctx.site);
  budgets.set(ctx, budget);
  return budget;
}

export type Absent = { none: string; sure: boolean };     // not sure when the thing may exist
export type Document = { url: string; finalUrl: string; value: Record<string, unknown> };

const held = (address: string, why: string): Absent => ({ none: `${cut(address)} was not asked: ${why}`, sure: false });

const locationOf = ({ status, headers }: Fetched): string | null =>
  (status >= 300 && status < 400 ? headers.get('location') : null);

// What the host of `beside` answers for an address that no site has: null when that is not known,
// `spent` when it may not be asked.
async function missingAt(ctx: SiteContext, beside: string, accept?: string): Promise<Fetched | 'spent' | null> {
  const url = new URL(MISSING_PATH, beside);
  if (budgetOf(ctx).request(url, accept, false) !== null) return 'spent';
  try {
    return await ctx.fetcher.get(url.href, { accept, redirects: false });
  } catch {
    return null;
  }
}

const placeOf = (location: string, base: string): string | null => {
  const url = URL.parse(location, base);
  return url === null ? null : url.origin + url.pathname;
};

// The answer for a document, or why there is none. Many sites send every address that they do not
// have to a sign-in page, which can be the address that starts a sign-in. So a redirect is followed
// only when `isSame` takes the next address for the same document at another place. Another redirect
// shows absence when any address gets it, and else leaves open what is there.
async function askFor(
  ctx: SiteContext, start: URL, isSame: (next: URL) => boolean, accept?: string,
): Promise<{ response: Fetched } | Absent> {
  const at = cut(start.href);
  let spent: URL | null = null;
  const read = await readHops(ctx, start, { accept }, (url, hop) => {
    if (hop > 0 && !isSame(url)) return 'it is not the same document';
    const why = budgetOf(ctx).request(url, accept, hop === 0);
    if (why !== null) spent = url;
    return why;
  });
  if (!('why' in read)) {
    requireAnswer(read);
    if (read.status === 200 && read.truncated) throw new Error(`${read.finalUrl} is larger than 5 MB`);
    return { response: read };
  }
  if (spent !== null) return held((spent as URL).href, read.why);
  if (read.next === null) return held(start.href, read.why);
  const { location, url: next } = read.next;
  const missing = await missingAt(ctx, read.at.href, accept);
  const usual = missing === null || missing === 'spent' ? null : locationOf(missing);
  const everywhere = usual !== null && placeOf(usual, read.at.href) === placeOf(location, read.at.href);
  return everywhere ? { none: `${at} redirects as an address that does not exist`, sure: true }
    : { none: `${at} redirects to ${cut(next?.href ?? location)}, which was not followed`, sure: false };
}

/** One kind of document. `gated`: the statuses that leave open whether it exists. */
interface Kind { isOne: (value: Record<string, unknown>) => boolean; gated: number[]; refusal: Refusal }

async function documentAt(ctx: SiteContext, address: string, { isOne, gated, refusal }: Kind): Promise<Document | Absent> {
  const url = mayAsk(ctx, address);
  if (url === null) return held(address, 'it is not a public http(s) address');
  const refused = refusal(url);
  if (refused !== null) return held(address, refused);
  const kind = (path: string): string | undefined => KNOWN.exec(path)?.[1];
  const accept = 'application/json';
  const answer = await askFor(ctx, url, (next) => refusalOfMetadata(next) === null && kind(next.pathname) === kind(url.pathname), accept);
  if ('none' in answer) return answer;
  const { response } = answer;
  const at = cut(address);
  const file = jsonObjectOf(response);
  if ('none' in file) return { none: `${at} ${file.none}`, sure: !gated.includes(response.status) };
  if (!isOne(file.value)) return { none: `${at} is not OAuth metadata`, sure: true };
  const missing = await missingAt(ctx, response.finalUrl, accept);
  if (missing === 'spent') return { none: `${at} could not be told from an address that does not exist: ${SPENT}`, sure: false };
  const beside = missing === null ? { none: '' } : jsonObjectOf(missing);
  return 'none' in beside || !isOne(beside.value) ? { url: url.href, finalUrl: response.finalUrl, value: file.value }
    : { none: `${at} answers as an address that does not exist`, sure: true };
}

// ---- The metadata of a server ----

export type ServerMetadata = Document | Absent;

// what `issuer` must be: the address that it was asked for, or its twin with or without `www.` that answered
const namesIssuer = (issuer: string, { url, finalUrl, value }: Document): boolean => {
  const given = String(value['issuer']);
  const [{ hostname, pathname }, final] = [new URL(issuer), new URL(finalUrl)];
  return sameAddress(given, issuer)
    || (finalUrl !== url && sameHostname(hostname, final.hostname) && sameAddress(given, final.origin + pathname));
};

const SERVERS: Kind = { isOne: (value) => isText(value['issuer']), gated: [401, 403], refusal: refusalOfMetadata };

/**
 * The metadata of the authorization server at `issuer`, at the first place that names this issuer,
 * else at the first that has any. Throws when a place gave no answer to judge and no other has it.
 */
export const serverMetadata: (ctx: SiteContext, issuer: string) => Promise<ServerMetadata> = perRun(async (ctx, issuer) => {
  if (mayAsk(ctx, issuer) === null) return held(issuer, 'it is not a public http(s) address');
  if (/[?#]/.test(issuer)) return held(issuer, 'its address holds a query or a fragment');
  let other: Document | null = null;
  let absent: Absent | null = null;
  let failed: Failed = null;
  for (const address of metadataUrls(issuer)) {
    try {
      const found = await documentAt(ctx, address, SERVERS);
      if ('none' in found) absent = absent === null || (absent.sure && !found.sure) ? found : absent;
      else if (namesIssuer(issuer, found)) return found;
      else other ??= found;
    } catch (error) {
      failed ??= { error };
    }
  }
  if (other !== null) return other;
  if (failed !== null) throw failed.error;
  return absent!;                  // there are two places at least
});

/** An authorization server that the site names. `guessed`: only the origin of an endpoint is known. */
export interface Issuer { issuer: string; own: boolean; guessed: boolean; from: string }

// ---- What metadata lacks ----

const listOf = (value: unknown): unknown[] | null => (Array.isArray(value) ? value : null);
const hasEntry = (value: unknown): boolean => listOf(value)?.some(isText) === true;

// the grant types that a server offers, `null` when it does not say, which stands for the code and the implicit one
const grantsOf = (value: Record<string, unknown>): unknown[] | null => listOf(value['grant_types_supported']);

/** The grant types that the metadata lists, or null when it lists none. */
export const grantNames = (value: Record<string, unknown>): string[] | null => grantsOf(value)?.filter(isText) ?? null;

/** The endpoints that the grant types of a server need. */
export function neededEndpoints(value: Record<string, unknown>): string[] {
  const grants = grantsOf(value);
  const authorization = grants === null || grants.includes('authorization_code') || grants.includes('implicit');
  const token = grants === null || grants.length === 0 || grants.some((grant) => grant !== 'implicit');
  return [...(token ? ['token_endpoint'] : []), ...(authorization ? ['authorization_endpoint'] : [])];
}

export const lacksEndpoints = (value: Record<string, unknown>): string[] =>
  neededEndpoints(value).filter((name) => !isText(value[name]));

/** The required members that the metadata lacks: of RFC 8414, and of OpenID Connect at its address. */
export function lacksMembers({ url, value }: Document): string[] {
  const grants = grantsOf(value);
  const responds = grants === null || grants.includes('authorization_code') || grants.includes('implicit');
  const lists = [
    ...(responds ? ['response_types_supported'] : []),
    ...(url.includes(OPENID) ? ['subject_types_supported', 'id_token_signing_alg_values_supported'] : []),
  ];
  return [
    ...lacksEndpoints(value), ...lists.filter((name) => !hasEntry(value[name])),
    ...(url.includes(OPENID) && !isText(value['jwks_uri']) ? ['jwks_uri'] : []),
  ];
}

const ENDPOINTS = [
  'issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri', 'registration_endpoint', 'device_authorization_endpoint',
  'introspection_endpoint', 'revocation_endpoint', 'end_session_endpoint',
];

/** What is wrong with the addresses in the metadata: another issuer than the one asked for, or no https. */
export function wrongAddresses(ctx: SiteContext, { issuer, guessed }: Pick<Issuer, 'issuer' | 'guessed'>, found: Document): string[] {
  const local = isPrivateHost(new URL(ctx.site).hostname);
  const open = local ? undefined : ENDPOINTS.find((name) => isText(found.value[name]) && !/^https:\/\//i.test(String(found.value[name])));
  return [
    ...(guessed || namesIssuer(issuer, found) ? [] : [`names the issuer ${cut(String(found.value['issuer']))}, not ${cut(issuer)}`]),
    ...(open === undefined ? [] : [`has a value of ${open} that is not https`]),
  ];
}

/** Whether the server offers the authorization code grant, which S256 protects. */
export const needsS256 = (value: Record<string, unknown>): boolean => grantsOf(value)?.includes('authorization_code') ?? true;

export const hasS256 = (value: Record<string, unknown>): boolean =>
  listOf(value['code_challenge_methods_supported'])?.includes('S256') === true;

export const hasScopes = (value: Record<string, unknown>): boolean => hasEntry(value['scopes_supported']);

// ---- The security schemes of the API ----

interface Scheme { name: string; value: Record<string, unknown> }

/** The first security schemes that a document declares, references followed. */
export function schemesOf({ root }: Pick<OpenApi, 'root'>): Scheme[] {
  const { components, securityDefinitions } = root;
  const listed = isObject(components) ? components['securitySchemes'] : securityDefinitions;
  if (!isObject(listed)) return [];
  return Object.entries(listed).slice(0, LISTED).flatMap(([name, written]) => {
    const value = resolveRef(root, written);
    return isObject(value) && isText(value['type']) ? [{ name, value }] : [];
  });
}

// whether an operation that is not open takes a token of one of these schemes
const asksToken = ({ root, operations }: OpenApi, schemes: Scheme[]): boolean => {
  const names = schemes.filter(({ value: { type } }) => type === 'oauth2' || type === 'openIdConnect').map(({ name }) => name);
  return operations.some(({ open, value }) => {
    const security = securityOf(root, value);
    return !open && Array.isArray(security) && security.slice(0, LISTED)
      .some((need: unknown) => isObject(need) && names.some((name) => Object.hasOwn(need, name)));
  });
};

type Named = Pick<Issuer, 'issuer' | 'guessed' | 'from'>;

function issuersOfApi({ url: from }: OpenApi, schemes: Scheme[]): Named[] {
  return schemes.flatMap(({ value }): Named[] => {
    const { type, openIdConnectUrl, flows } = value;
    if (type === 'openIdConnect') {
      const url = isText(openIdConnectUrl) ? URL.parse(openIdConnectUrl, from)?.href : undefined;
      return url?.endsWith(OPENID) ? [{ issuer: url.slice(0, -OPENID.length), guessed: false, from }] : [];
    }
    if (type !== 'oauth2') return [];
    // Swagger 2.0 has the addresses in the scheme itself
    const holders = isObject(flows) ? Object.values(flows).slice(0, LISTED).filter(isObject) : [value];
    return holders.flatMap(({ authorizationUrl, tokenUrl }) => [authorizationUrl, tokenUrl].flatMap((address) => {
      const url = isText(address) ? URL.parse(address, from) : null;
      return url === null ? [] : [{ issuer: url.origin, guessed: true, from }];
    }));
  });
}

// ---- The survey ----

export interface Resource { address: string; why: string }         // an address that agents call and that needs a token
/** `asked`: the address of the resource that it was looked up for. */
export interface ResourceDocument extends Document { asked: string }
export interface SignIn {
  resources: Resource[];
  addresses: string[];                                   // every address of an MCP server or the API, with a token or without
  documents: ResourceDocument[];
  lacking: Array<{ address: string; why: string; sure: boolean }>;     // resources on an own host without a document
  issuers: Issuer[];                                     // the first 3
  accounts: string | null;                               // the first thing that shows that some caller signs in
  unasked: string | null;                                // an MCP server that may need a token, and why that is not known
  failed: Failed;
}

/** True for a document at the root of its origin, which holds for every resource there. */
export const isAtRoot = ({ url }: Pick<Document, 'url'>): boolean => pathOf(new URL(url)) === RESOURCE;

// a challenge can name any host, and those that a run asks have a fixed number
const refusalOfResource = (ctx: SiteContext): Refusal => (url) => (ownHost(ctx, url) ? refusalOfMetadata(url) : 'it is not on the site');

// a client without a token gets nothing from a document that asks for one, so a 401 shows a fault
const resourcesOf = (ctx: SiteContext): Kind => ({
  isOne: (value) => isText(value['resource']) || Array.isArray(value['authorization_servers']),
  gated: [403], refusal: refusalOfResource(ctx),
});

// a challenge that a token answers; without one, an MCP server still means a token
const isBearer = (challenge: string): boolean => /(^|[\s,])(bearer|dpop)(?![^\s,])/i.test(challenge);

function metadataIn(challenge: string): string | null {
  const [, quoted, bareword] = /(?:^|[\s,])resource_metadata=(?:"([^"]*)"|([^\s,"]+))/i.exec(challenge) ?? [];
  return quoted ?? bareword ?? null;
}

export const signIn = perRun(async (ctx): Promise<SignIn> => {
  const failures: unknown[] = [];
  const attempt = async (work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      failures.push(error);
    }
  };
  const resources: Array<Resource & { named: string | null }> = [];
  const accounts: string[] = [];
  const { origin } = new URL(ctx.site);

  const { servers, failed, doubtful } = await mcpServers(ctx);
  const unasked = doubtful === null ? [] : [doubtful];
  const endpoints = servers.flatMap(({ endpoint, transport }) => (endpoint === null || transport === 'sse' ? [] : [endpoint]));
  for (const endpoint of endpoints) {
    await attempt(async () => {
      const answer = await askMcp(ctx, endpoint);
      if (answer.kind === 'not-asked') unasked.push(`the MCP server at ${cut(endpoint)} may ask for sign-in: ${answer.why}`);
      if (answer.kind !== 'sign-in') return;
      accounts.push(`${cut(endpoint)} asks for sign-in`);
      const { challenge } = answer;
      if (challenge !== '' && !isBearer(challenge)) return;
      resources.push({ address: endpoint, why: 'the MCP server asks for sign-in', named: metadataIn(challenge) });
    });
  }
  await attempt(async () => {
    const { status, headers } = await ctx.fetcher.get(ctx.site);
    const challenge = status === 401 ? headers.get('www-authenticate') : null;
    if (challenge !== null && isBearer(challenge)) resources.push({ address: origin, why: 'the home page asks for a token', named: metadataIn(challenge) });
  });

  const { document, bases, failed: unread } = await apiSite(ctx);
  const schemes = document === null ? [] : schemesOf(document);
  if (schemes.length > 0) accounts.push(`${cut(document!.url)} describes the sign-in "${cut(schemes[0]!.name)}"`);
  const base = bases[0]?.url;
  if (base !== undefined && document !== null && asksToken(document, schemes)) {
    resources.push({ address: base, why: 'the OpenAPI document asks for a token', named: null });
  }

  const documents: ResourceDocument[] = [];
  const lacking: SignIn['lacking'] = [];
  const own = resources.filter(({ address }) => ownHost(ctx, new URL(address)));
  const wanted = own.some(({ address }) => address === origin) ? own : [{ address: origin, why: '', named: null }, ...own];
  for (const { address, why, named } of wanted) {
    const url = new URL(address);
    const places = [...(named === null ? [] : [named]), `${url.origin}${RESOURCE}${pathOf(url)}`, `${url.origin}${RESOURCE}`];
    let absent: Absent | null = null;
    let found: Document | null = null;
    for (const place of new Set(places)) {
      await attempt(async () => {
        const read = await documentAt(ctx, place, resourcesOf(ctx));
        if (!('none' in read)) found = read;
        // the first reason, or the first that leaves it open
        else if (absent === null || (absent.sure && !read.sure)) absent = read;
      });
      if (found !== null) break;
    }
    if (found !== null) documents.push({ ...(found as Document), asked: address });
    else if (why !== '') {
      const { none, sure } = absent ?? { none: 'its document could not be read', sure: false };
      lacking.push({ address, why: none, sure });
    }
  }

  const named = [
    ...documents.flatMap(({ url: from, value }) => (listOf(value['authorization_servers']) ?? []).slice(0, LISTED)
      .filter(isText).map((issuer): Named => ({ issuer, guessed: false, from }))),
    ...(document === null ? [] : issuersOfApi(document, schemes)),
  ];
  const declared = named.filter(({ guessed }) => !guessed);
  const origins = new Set(declared.map(({ issuer }) => URL.parse(issuer)?.origin));
  const issuers: Issuer[] = [];
  // the origin of an endpoint says nothing more where a server is known by its name
  for (const each of [...declared, ...named.filter(({ issuer, guessed }) => guessed && !origins.has(issuer))]) {
    const url = mayAsk(ctx, each.issuer);
    if (url === null || issuers.length === ISSUERS || issuers.some(({ issuer }) => sameAddress(issuer, each.issuer))) continue;
    issuers.push({ ...each, own: ownHost(ctx, url) });
    // the hosts are given out here, in this order, and not to the check that asks first
    budgetOf(ctx).host(url);
  }
  // what a file would say that was not asked for takes nothing away from what is known
  const described = unread === null || unread.error instanceof NotReadError ? null : { error: notRead(unread) };
  return {
    resources: resources.map(({ address, why }) => ({ address, why })),
    addresses: [...endpoints, ...bases.map(({ url }) => url)],
    documents, lacking, issuers, accounts: accounts[0] ?? null, unasked: unasked[0] ?? null,
    failed: failed ?? described ?? (failures.length === 0 ? null : { error: failures[0] }),
  };
});

/** `message` for a skip, with what is not known of an MCP server. */
export const skipOf = ({ unasked }: SignIn, message: string): Finding =>
  ({ status: 'skip', message: unasked === null ? message : `${message}; ${unasked}` });

// ---- auth.md ----

/** A text file that tells an agent how to register, at `address`, or why there is none. Throws when it cannot be read. */
export async function authFile(ctx: SiteContext, address: string): Promise<{ url: string; body: string } | Absent> {
  const url = mayAsk(ctx, address);
  const refused = url === null ? 'it is not a public http(s) address' : refusalOfText(ctx)(url);
  if (refused !== null) return held(address, refused);
  const { name } = partsOf(url!);
  const answer = await askFor(ctx, url!, (next) => next.search === '' && partsOf(next).name === name);
  if ('none' in answer) return answer;
  const { response } = answer;
  const { status, body } = response;
  const none = (why: string): Absent => ({ none: `${cut(address)} ${why}`, sure: status !== 403 });
  if (status !== 200) return none(`answered ${status}`);
  if (isHtml(response)) return none('is HTML, not a text file');
  if (body.trim() === '') return none('is empty');
  if (readJson(response) !== null) return none('is JSON, not a text file');
  const missing = await missingAt(ctx, response.finalUrl);
  if (missing === 'spent') return { none: `${cut(address)} could not be told from an address that does not exist: ${SPENT}`, sure: false };
  return missing?.status === 200 && missing.body === body ? none('answers as an address that does not exist')
    : { url: response.finalUrl, body };
}
