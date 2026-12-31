// The site's MCP servers, their cards, and the opening exchange with one. This
// is the only module that sends a POST. What it can send is all in `messages`,
// and nothing that a site says becomes a part of it.
import { isObject } from '../adapters/shared.ts';
import { bare } from './access.ts';
import { aiCatalog, poppy, poppyApis } from './agent-files.ts';
import {
  cut, homePage, isHtml, MISSING_PATH, notTextFile, perRun, readFile, readJson, readJsonObject, requireAnswer, typeOf, type Failed,
  type SiteContext,
} from './check.ts';
import type { Fetched } from './fetcher.ts';
import { pageLinks, plainAddress, webAddresses } from './links.ts';
import { mayAsk } from './local.ts';
import { markdownLinks } from './markdown.ts';
import { refusalOf, refusalOfFile } from './refusal.ts';

type Json = Record<string, unknown>;

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

// ---- The exchange ----

const CURRENT = '2026-07-28';              // the first revision without `initialize`
const OLDER = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const ACCEPT = 'application/json, text/event-stream';
const UNSUPPORTED = -32022;                // the error for a version that the server does not speak
const LONGEST_SESSION = 1_000;             // characters of a session id that is sent back
const META = 'io.modelcontextprotocol';

interface Message { jsonrpc: '2.0'; id?: number; method: string; params?: unknown }

// every message that is ever sent; `version` is that of this tool
function messages(version: string) {
  const clientInfo = { name: 'agentic-rollcall', version };
  const params = {
    _meta: { [`${META}/protocolVersion`]: CURRENT, [`${META}/clientInfo`]: clientInfo, [`${META}/clientCapabilities`]: {} },
  };
  return {
    discover: { jsonrpc: '2.0', id: 1, method: 'server/discover', params },
    list: { jsonrpc: '2.0', id: 2, method: 'tools/list', params },
    initialize: { jsonrpc: '2.0', id: 3, method: 'initialize', params: { protocolVersion: OLDER[0], capabilities: {}, clientInfo } },
    initialized: { jsonrpc: '2.0', method: 'notifications/initialized' },
    olderList: { jsonrpc: '2.0', id: 4, method: 'tools/list' },
  } satisfies Record<string, Message>;
}

export type McpAnswer =
  | { kind: 'tools'; count: number; version: string }
  | { kind: 'no-tools'; why: string }                   // the exchange worked, the list did not
  | { kind: 'sign-in'; challenge: string }              // WWW-Authenticate of the 401, '' for none
  | { kind: 'unclear'; why: string }
  | { kind: 'no-server'; why: string };

interface Reply { method: string; response: Fetched; result: Json | null; error: Json | null }

// Reads the events of a stream line by line until the one that answers `id`.
function eventReader(id: number | undefined): { line: (text: string) => boolean; last: (body: string) => unknown } {
  let data: string[] = [];
  let found: unknown = null;
  const line = (text: string): boolean => {
    if (text !== '') {
      if (/^data(:|$)/.test(text)) data.push(text.slice(5).replace(/^ /, ''));
      return false;
    }
    const value = readJson({ body: data.join('\n') })?.value;
    data = [];
    // a server's own request can have the same id
    if (isObject(value) && value['id'] === id && (value['result'] ?? value['error']) !== undefined) found = value;
    return found !== null;
  };
  // what comes after the last line end was not given to `line`
  const last = (body: string): unknown => {
    if (found === null) {
      line(body.slice(body.lastIndexOf('\n') + 1));
      line('');
    }
    return found;
  };
  return { line, last };
}

async function send(ctx: SiteContext, endpoint: string, message: Message, headers: Record<string, string> = {}): Promise<Reply> {
  const events = eventReader(message.id);
  const response = await ctx.fetcher.post(endpoint, message, {
    headers: { accept: ACCEPT, ...headers },
    // nothing answers a notification
    ends: message.id === undefined ? () => true : events.line,
  });
  if (response.truncated) throw new Error(`${endpoint} answered with more than 5 MB`);
  const value = typeOf(response) === 'text/event-stream' ? events.last(response.body) : readJson(response)?.value;
  const { result, error } = isObject(value) ? value : {};
  return { method: message.method, response, result: isObject(result) ? result : null, error: isObject(error) ? error : null };
}

const signIn = ({ response: { status, headers } }: Reply): McpAnswer | null =>
  (status === 401 ? { kind: 'sign-in', challenge: headers.get('www-authenticate') ?? '' } : null);

function answered({ method, response: { status }, error }: Reply, lacking: string): string {
  const what = error !== null ? ` and the error "${cut(String(error['message'] ?? error['code']))}"`
    : status === 200 ? ` and ${lacking}` : '';
  return `answered ${method} with ${status}${what}`;
}

const lacksTools = ({ result }: Reply): boolean => {
  const capabilities = result?.['capabilities'];
  return isObject(capabilities) && capabilities['tools'] === undefined;
};
const NO_TOOLS: McpAnswer = { kind: 'no-tools', why: 'does not say that it has tools' };

async function listTools(
  ctx: SiteContext, endpoint: string, message: Message, headers: Record<string, string>, version: string,
): Promise<McpAnswer> {
  const reply = await send(ctx, endpoint, message, headers);
  requireAnswer(reply.response);
  const tools = reply.result?.['tools'];
  if (Array.isArray(tools)) return { kind: 'tools', count: tools.length, version };
  return signIn(reply) ?? { kind: 'no-tools', why: answered(reply, 'no list of tools') };
}

// the versions that the answer to `server/discover` names
function versionsOf({ result, error }: Reply): string[] {
  const data = error?.['code'] === UNSUPPORTED ? error['data'] : undefined;
  const listed = result?.['supportedVersions'] ?? (isObject(data) ? data['supported'] : undefined);
  return Array.isArray(listed) ? listed.filter(isText) : [];
}

// null leaves it to the older exchange: a server of an older revision can answer this in any way
async function currentExchange(ctx: SiteContext, endpoint: string): Promise<McpAnswer | null> {
  const { discover, list } = messages(ctx.version);
  const headers = (method: string) => ({ 'mcp-protocol-version': CURRENT, 'mcp-method': method });
  let first: Reply;
  try {
    first = await send(ctx, endpoint, discover, headers(discover.method));
  } catch {
    return null;
  }
  if (first.response.status === 429) requireAnswer(first.response);
  const versions = versionsOf(first);
  if (first.result !== null && versions.includes(CURRENT)) {
    return lacksTools(first) ? NO_TOOLS : listTools(ctx, endpoint, list, headers(list.method), CURRENT);
  }
  if (versions.length > 0 && !versions.some((version) => version === CURRENT || OLDER.includes(version))) {
    return { kind: 'unclear', why: `speaks only versions of the protocol that are not known here: ${cut(versions.join(', '))}` };
  }
  return signIn(first);
}

const ABSENT = new Set([404, 405, 410]);

async function olderExchange(ctx: SiteContext, endpoint: string): Promise<McpAnswer> {
  const { initialize, initialized, olderList } = messages(ctx.version);
  const opened = await send(ctx, endpoint, initialize);
  requireAnswer(opened.response);
  const denied = signIn(opened);
  if (denied !== null) return denied;
  const { status, headers } = opened.response;
  const version = opened.result?.['protocolVersion'];
  if (!isText(version)) {
    // a server of the current revision alone answers a method that it does not know with 404 and an error
    if (opened.error === null && ABSENT.has(status)) return { kind: 'no-server', why: answered(opened, '') };
    if (status === 200 && isHtml(opened.response)) return { kind: 'no-server', why: 'answered initialize with a web page' };
    return { kind: 'unclear', why: answered(opened, 'no result of the protocol') };
  }
  // it is sent back in a header
  if (!/^\d{4}-\d\d-\d\d$/.test(version)) {
    return { kind: 'unclear', why: `answered initialize with a version that is no date: ${cut(version)}` };
  }
  const session = headers.get('mcp-session-id');
  const next = {
    'mcp-protocol-version': version,
    ...(session !== null && session.length <= LONGEST_SESSION ? { 'mcp-session-id': session } : {}),
  };
  try {
    await send(ctx, endpoint, initialized, next);
  } catch {
    // the list shows whether the server goes on
  }
  return lacksTools(opened) ? NO_TOOLS : listTools(ctx, endpoint, olderList, next, version);
}

/**
 * What the server at `endpoint` answers to the messages that open a connection and to the request
 * for its tools, at most 4. `endpoint` is one that `mcpServers` gives. Throws when it gave no answer
 * to judge.
 */
export const askMcp = perRun(async (ctx, endpoint): Promise<McpAnswer> =>
  await currentExchange(ctx, endpoint) ?? olderExchange(ctx, endpoint));

// ---- Cards ----

export const CARD_TYPE = 'application/mcp-server-card+json';
const CARDS = ['/.well-known/mcp/server-card.json', '/.well-known/mcp/server-card', '/.well-known/mcp.json'];
const REMOTES = 20;        // read of one card
const REACHED = ['remotes', 'transport', 'url', 'endpoint', 'serverUrl'];

export interface McpCard { url: string; value: Json }        // url: where it is, after redirects
/** Where a server answers. `held` is why that address is not asked, a `fault` when no other client can ask it either. */
export interface Place { endpoint: string | null; transport: 'http' | 'sse'; held: { why: string; fault: boolean } | null }

/** The name that a card gives, or null. */
export function nameOf({ name, serverInfo }: Json): string | null {
  if (isText(name)) return name;
  return isObject(serverInfo) && isText(serverInfo['name']) ? serverInfo['name'] : null;
}

const isCard = (value: Json): boolean => (typeof value['$schema'] === 'string' && value['$schema'].includes('server-card'))
  || (nameOf(value) !== null && REACHED.some((member) => value[member] !== undefined));

function placeAt(ctx: SiteContext, address: string, base: string, type?: unknown): Place {
  const kind = isText(type) ? type.toLowerCase() : '';
  const resolved = URL.parse(address, base);
  const transport = kind === 'sse' || (kind === '' && /\/sse\/?$/i.test(resolved?.pathname ?? '')) ? 'sse' : 'http';
  const held = (why: string, fault: boolean): Place => ({ endpoint: null, transport, held: { why, fault } });
  const url = resolved === null ? null : mayAsk(ctx, resolved);
  if (url === null) return held(`${cut(address)} is not a public http(s) address`, true);
  url.hash = '';
  const refused = refusalOf(url);
  return refused === null ? { endpoint: url.href, transport, held: null } : held(`${cut(url.href)} was not asked: ${refused}`, false);
}

// the address of a remote with the defaults of its variables
function remotePlace(ctx: SiteContext, { url, type, variables }: Json & { url: string }, base: string): Place {
  let lacks = false;
  const address = url.replace(/\{([^{}]*)\}/g, (whole, name: string) => {
    const variable = isObject(variables) ? variables[name] : undefined;
    const value = isObject(variable) ? variable['default'] : undefined;
    lacks ||= typeof value !== 'string';
    return typeof value === 'string' ? value : whole;
  });
  return lacks
    ? { endpoint: null, transport: 'http', held: { why: `${cut(url)} needs a value that only a user can give`, fault: false } }
    : placeAt(ctx, address, base, type);
}

/** Where a card says that its server answers, or null when it names no place. */
export function placeOfCard(ctx: SiteContext, { url: base, value }: McpCard): Place | null {
  const { remotes, transport, packages } = value;
  const listed: unknown[] = Array.isArray(remotes) ? remotes.slice(0, REMOTES) : [];
  const places = listed.flatMap((remote) => (isObject(remote) && isText(remote['url'])
    ? [remotePlace(ctx, { ...remote, url: remote['url'] }, base)] : []));
  const older = isObject(transport) ? transport : { type: transport };
  const address = [older['endpoint'], older['url'], value['endpoint'], value['serverUrl'], value['url']].find(isText);
  if (places.length === 0 && address !== undefined) places.push(placeAt(ctx, address, base, older['type']));
  const best = places.find(({ endpoint, transport: by }) => endpoint !== null && by === 'http')
    ?? places.find(({ endpoint }) => endpoint !== null) ?? places[0];
  if (best !== undefined) return best;
  return older['type'] === 'stdio' || (Array.isArray(packages) && packages.length > 0)
    ? { endpoint: null, transport: 'http', held: { why: 'the server runs on the machine of its caller', fault: false } } : null;
}

type Found = McpCard | { none: string };

// throws as `readJsonObject` does
async function cardAt(ctx: SiteContext, address: string): Promise<Found> {
  const file = await readJsonObject(ctx, address, `${CARD_TYPE}, application/json;q=0.9`);
  if ('none' in file) return { none: `${cut(address)} ${file.none}` };
  return isCard(file.value) ? { url: file.response.finalUrl, value: file.value } : { none: `${cut(address)} is not a server card` };
}

// at an address that the site did not name, so its server may give any address the same answer
async function guessedCard(ctx: SiteContext, address: string): Promise<Found> {
  const found = await cardAt(ctx, address);
  if ('none' in found) return found;
  try {
    const beside = await cardAt(ctx, new URL(MISSING_PATH, address).href);
    return 'none' in beside ? found : { none: `${cut(address)} answers as an address that does not exist` };
  } catch {
    return found;
  }
}

// ---- The servers of the site ----

const MOST = 3;            // servers judged, and addresses that are sent a POST

export interface McpServer extends Place {
  from: string;                                         // where it was found, for messages
  card: McpCard | null;
  noCard: { why: string; sure: boolean } | null;        // why there is none, when card is null; not sure when it may exist
}

const NOWHERE: Place = { endpoint: null, transport: 'http', held: null };

// the server of a catalog's entry
async function entryServer(ctx: SiteContext, { url, data }: { url: string | null; data: Json | null }, catalog: string): Promise<McpServer> {
  const without = (why: string, sure = true): McpServer => ({ ...NOWHERE, from: 'the AI catalog', card: null, noCard: { why, sure } });
  let card: Found;
  if (data !== null && isCard(data)) card = { url: catalog, value: data };
  else if (url === null) return without('its entry in the AI catalog holds no card');
  else {
    const address = mayAsk(ctx, url);
    if (address === null) return without(`${cut(url)} is not a public http(s) address`);
    const refused = refusalOfFile(address);
    if (refused !== null) return without(`${cut(url)} was not asked: ${refused}`, false);
    card = await cardAt(ctx, url);
  }
  return 'none' in card ? without(card.none)
    : { ...placeOfCard(ctx, card) ?? NOWHERE, from: 'the AI catalog', card, noCard: null };
}

const siteLink = (site: string, { hostname, pathname }: URL): boolean =>
  (bare(hostname) === site || hostname.endsWith(`.${site}`)) && (/\/mcp\/?$/i.test(pathname) || hostname.startsWith('mcp.'));

const bareAddress = (address: string): string => plainAddress(address).replace(/^https?:/, '');

// The address of a link when it answers a GET as an MCP endpoint does and not as a web page. Of the
// redirects, only one that changes no more than the closing slash or the scheme is followed.
async function endpointBehind(ctx: SiteContext, link: string): Promise<string | null> {
  const get = (url: string): Promise<Fetched> => ctx.fetcher.get(url, { accept: ACCEPT, body: false, redirects: false });
  let response = await get(link);
  const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
  const to = location === null ? null : URL.parse(location, link)?.href ?? null;
  if (to !== null && bareAddress(to) === bareAddress(link)) response = await get(to);
  requireAnswer(response);
  const type = typeOf(response);
  if (type === 'text/html') return null;
  return type === 'text/event-stream' || [400, 401, 405, 406].includes(response.status) ? response.url : null;
}

// a page behind a password also answers 401, and names another way to sign in
const isMcp = (answer: McpAnswer): boolean => answer.kind === 'tools' || answer.kind === 'no-tools'
  || (answer.kind === 'sign-in' && (answer.challenge === '' || /(^|[\s,])(bearer|dpop)(?![^\s,])/i.test(answer.challenge)));

/** The site's MCP servers, the first 3, and the first file or address that could not be read. */
export const mcpServers = perRun(async (ctx): Promise<{ servers: McpServer[]; failed: Failed }> => {
  const servers: McpServer[] = [];
  const failures: unknown[] = [];
  const attempt = async (work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      failures.push(error);
    }
  };
  const isKnown = (address: string): boolean =>
    servers.some(({ endpoint }) => endpoint !== null && plainAddress(endpoint) === plainAddress(address));
  const add = (server: McpServer): void => {
    if (servers.length < MOST && (server.endpoint === null || !isKnown(server.endpoint))) servers.push(server);
  };
  // a server that no card names; the final form of the card has a place below its endpoint
  const addWithout = async (place: Place, from: string): Promise<void> => {
    if (servers.length === MOST || (place.endpoint !== null && isKnown(place.endpoint))) return;
    const server: McpServer = { ...place, from, card: null, noCard: { why: 'its endpoint was not asked', sure: false } };
    add(server);
    if (place.endpoint === null) return;
    const address = `${plainAddress(place.endpoint)}/server-card`;
    server.noCard = { why: `${cut(address)} could not be read`, sure: false };
    await attempt(async () => {
      const found = await guessedCard(ctx, address);
      if ('none' in found) server.noCard = { why: `${found.none}, and no other card names this server`, sure: true };
      else Object.assign(server, { card: found, noCard: null });
    });
  };

  await attempt(async () => {
    const catalog = await aiCatalog(ctx);
    if ('none' in catalog) return;
    for (const entry of catalog.entries.filter(({ type }) => type.toLowerCase() === CARD_TYPE).slice(0, MOST)) {
      await attempt(async () => add(await entryServer(ctx, entry, catalog.finalUrl)));
    }
  });
  let known = false;
  for (const path of CARDS) {
    if (known) break;
    await attempt(async () => {
      const address = new URL(path, ctx.site).href;
      const card = await guessedCard(ctx, address);
      if ('none' in card) return;
      known = true;
      add({ ...placeOfCard(ctx, card) ?? NOWHERE, from: address, card, noCard: null });
    });
  }
  await attempt(async () => {
    const file = await poppy(ctx);
    if ('none' in file) return;
    for (const { url } of poppyApis(file.value).filter(({ type }) => type.toLowerCase() === 'mcp')) {
      await addWithout(placeAt(ctx, url, file.finalUrl), 'poppy.json');
    }
  });

  const links: string[] = [];
  await attempt(async () => {
    const { root, url } = await homePage(ctx);
    links.push(...pageLinks(root, new URL(url)).pages.map((link) => link.url.href));
  });
  await attempt(async () => {
    const file = await readFile(ctx, '/llms.txt');
    if (notTextFile(file) === null) links.push(...webAddresses(markdownLinks(file.body), file.finalUrl));
  });
  const site = bare(new URL(ctx.site).hostname);
  const candidates = [...new Set(links)].filter((link) => siteLink(site, new URL(link)) && !isKnown(link)
    && placeAt(ctx, link, link).endpoint !== null);
  // so that no more than 3 addresses are sent a POST, whatever comes of it
  for (const link of candidates.slice(0, MOST - servers.length)) {
    await attempt(async () => {
      const endpoint = await endpointBehind(ctx, link);
      if (endpoint !== null && isMcp(await askMcp(ctx, endpoint))) {
        await addWithout({ endpoint, transport: 'http', held: null }, 'a link of the home page or llms.txt');
      }
    });
  }
  return { servers, failed: failures.length === 0 ? null : { error: failures[0] } };
});
