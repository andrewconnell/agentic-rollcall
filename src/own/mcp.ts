// The site's MCP servers, their cards, and the opening exchange with one. This
// is the only module that sends a POST. What it can send is all in `messages`,
// and nothing that a site says becomes a part of it.
import { isObject } from '../adapters/shared.ts';
import { bare, sameHostname } from './access.ts';
import { aiCatalog, poppy, poppyApis } from './agent-files.ts';
import {
  cut, homeIfPage, isHtml, jsonObjectOf, MISSING_PATH, notTextFile, perRun, readJson, requireAnswer, typeOf, type Failed, type SiteContext,
} from './check.ts';
import { NotReadError, readFile, readWhole } from './files.ts';
import { NotAskedError, type Fetched } from './fetcher.ts';
import { pageLinks, plainAddress, webAddresses } from './links.ts';
import { mayAsk } from './local.ts';
import { markdownLinks } from './markdown.ts';
import { refusalOf } from './refusal.ts';

type Json = Record<string, unknown>;

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

// ---- The exchange ----

const CURRENT = '2026-07-28';              // the first revision without `initialize`
const OLDER = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const ACCEPT = 'application/json, text/event-stream';
const UNSUPPORTED = -32022;                // the error for a version that the server does not speak
const SESSION = /^[\x21-\x7e]{1,4096}$/;     // a session id that is sent back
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
  | { kind: 'sse' }                                     // the retired transport, by how it answers a GET
  | { kind: 'not-asked'; why: string }                  // held back here, which says nothing of the server
  | { kind: 'unclear'; why: string }
  | { kind: 'no-server'; why: string };

// `ends`: what the exchange ends with, whatever else the answer holds
interface Reply { method: string; response: Fetched; result: Json | null; error: Json | null; ends: McpAnswer | null }
// where the messages of one exchange go: `at` changes with the one redirect that is followed
interface Line { at: string; moved: boolean }

// Reads the events of a stream line by line until the one that answers `id`.
function eventReader(id: number | undefined): { line: (text: string) => boolean; last: (body: string) => unknown } {
  let data: string[] = [];
  let found: unknown = null;
  const line = (text: string): boolean => {
    if (text !== '') {
      if (/^data(:|$)/.test(text)) data.push(text.slice(5).replace(/^ /, ''));
      return false;
    }
    if (data.length === 0) return false;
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

const isRedirect = (status: number): boolean => status >= 300 && status < 400;

// Takes the line to where a redirect leads, or says why it does not.
function follow(ctx: SiteContext, line: Line, method: string, { status, headers }: Fetched): McpAnswer | null {
  const location = [307, 308].includes(status) ? headers.get('location') : null;
  const to = location === null ? null : URL.parse(location, line.at);
  if (to === null) return { kind: 'unclear', why: `answered ${method} with ${status}, which does not send a POST on` };
  if (line.moved) return { kind: 'unclear', why: 'redirects more than once' };
  if (to.origin !== new URL(line.at).origin) return { kind: 'unclear', why: `redirects to another origin, ${cut(to.origin)}` };
  const { endpoint, held } = placeAt(ctx, to.href, to.href, 'http');
  if (endpoint === null) return { kind: 'not-asked', why: `redirects to an address that Rollcall does not ask: ${held!.why}` };
  line.at = endpoint;
  line.moved = true;
  return null;
}

async function send(ctx: SiteContext, line: Line, message: Message, headers: Record<string, string> = {}): Promise<Reply> {
  const { method } = message;
  const events = eventReader(message.id);
  const post = (): Promise<Fetched> => ctx.fetcher.post(line.at, message, {
    headers: { accept: ACCEPT, ...headers },
    // nothing answers a notification
    ends: message.id === undefined ? () => true : events.line,
  });
  const none = { method, result: null, error: null };
  let response = await post();
  while (isRedirect(response.status)) {
    const ends = follow(ctx, line, method, response);
    if (ends !== null) return { ...none, response, ends };
    response = await post();
  }
  if (response.truncated) throw new Error(`${line.at} answered with more than 5 MB`);
  if (response.status === 401) {
    return { ...none, response, ends: { kind: 'sign-in', challenge: response.headers.get('www-authenticate') ?? '' } };
  }
  const value = typeOf(response) === 'text/event-stream' ? events.last(response.body) : readJson(response)?.value;
  const { result, error } = isObject(value) ? value : {};
  return { method, response, result: isObject(result) ? result : null, error: isObject(error) ? error : null, ends: null };
}

function errorText({ message, code }: Json): string {
  if (isText(message)) return `the error "${cut(message)}"`;
  return typeof code === 'number' ? `the error ${code}` : 'an error';
}

function answered({ method, response: { status }, error }: Reply, lacking: string): string {
  const what = error !== null ? ` and ${errorText(error)}` : status === 200 ? ` and ${lacking}` : '';
  return `answered ${method} with ${status}${what}`;
}

const lacksTools = ({ result }: Reply): boolean => {
  const capabilities = result?.['capabilities'];
  return isObject(capabilities) && capabilities['tools'] === undefined;
};
const NO_TOOLS: McpAnswer = { kind: 'no-tools', why: 'does not say that it has tools' };

async function listTools(
  ctx: SiteContext, line: Line, message: Message, headers: Record<string, string>, version: string,
): Promise<McpAnswer> {
  const reply = await send(ctx, line, message, headers);
  requireAnswer(reply.response);
  const tools = reply.result?.['tools'];
  if (Array.isArray(tools)) return { kind: 'tools', count: tools.length, version };
  return reply.ends ?? { kind: 'no-tools', why: answered(reply, 'no list of tools') };
}

// the versions that the answer to `server/discover` names
function versionsOf({ result, error }: Reply): string[] {
  const data = error?.['code'] === UNSUPPORTED ? error['data'] : undefined;
  const listed = result?.['supportedVersions'] ?? (isObject(data) ? data['supported'] : undefined);
  return Array.isArray(listed) ? listed.filter(isText) : [];
}

// null leaves it to the older exchange: a server of an older revision can answer this in any way
async function currentExchange(ctx: SiteContext, line: Line): Promise<McpAnswer | null> {
  const { discover, list } = messages(ctx.version);
  const headers = (method: string) => ({ 'mcp-protocol-version': CURRENT, 'mcp-method': method });
  let first: Reply;
  try {
    first = await send(ctx, line, discover, headers(discover.method));
  } catch {
    return null;
  }
  if (first.response.status === 429) requireAnswer(first.response);
  const versions = versionsOf(first);
  if (first.result !== null && versions.includes(CURRENT)) {
    return lacksTools(first) ? NO_TOOLS : listTools(ctx, line, list, headers(list.method), CURRENT);
  }
  if (versions.length > 0 && !versions.some((version) => version === CURRENT || OLDER.includes(version))) {
    return { kind: 'unclear', why: `speaks only versions of the protocol that are not known here: ${cut(versions.join(', '))}` };
  }
  return first.ends;
}

const ABSENT = new Set([404, 405, 410]);
// how a server of the retired transport answers a POST to the address of its stream
const MAYBE_SSE = new Set([400, 404, 405]);

const getAt = (ctx: SiteContext, url: string): Promise<Fetched> =>
  ctx.fetcher.get(url, { accept: ACCEPT, body: false, redirects: false });

const streams = (response: Fetched): boolean => typeOf(response) === 'text/event-stream';

async function olderExchange(ctx: SiteContext, line: Line): Promise<McpAnswer> {
  const { initialize, initialized, olderList } = messages(ctx.version);
  const opened = await send(ctx, line, initialize);
  requireAnswer(opened.response);
  if (opened.ends !== null) return opened.ends;
  const { status, headers } = opened.response;
  const version = opened.result?.['protocolVersion'];
  if (!isText(version)) {
    if (MAYBE_SSE.has(status)) {
      const stream = await getAt(ctx, line.at);
      requireAnswer(stream);
      if (streams(stream)) return { kind: 'sse' };
    }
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
  if (session && !SESSION.test(session)) {
    return { kind: 'unclear', why: 'gave a session id that Rollcall does not send back: it is not 1 to 4,096 characters of visible ASCII' };
  }
  const next = { 'mcp-protocol-version': version, ...(session && { 'mcp-session-id': session }) };
  try {
    await send(ctx, line, initialized, next);
  } catch {
    // the list shows whether the server goes on
  }
  return lacksTools(opened) ? NO_TOOLS : listTools(ctx, line, olderList, next, version);
}

/** The rule whose question the exchange is. Without it in the run, no POST is sent. */
const ASKING = 'mcp-server-responds';
const NOT_IN_RUN = `it was not asked, because ${ASKING} is not among the rules of the run`;

// what a GET shows, which can only be that callers sign in
async function withoutPost(ctx: SiteContext, endpoint: string): Promise<McpAnswer> {
  try {
    const { status, headers } = await getAt(ctx, endpoint);
    if (status === 401) return { kind: 'sign-in', challenge: headers.get('www-authenticate') ?? '' };
  } catch {
    // a server need not answer a GET
  }
  return { kind: 'not-asked', why: NOT_IN_RUN };
}

/**
 * What the server at `endpoint` answers to the messages that open a connection and to the request
 * for its tools: at most 4, one more for a redirect, and a GET. `endpoint` is one that `mcpServers`
 * gives. Throws when it gave no answer to judge. In a run without `mcp-server-responds` there is a
 * GET alone.
 */
export const askMcp = perRun(async (ctx, endpoint): Promise<McpAnswer> => {
  if (!ctx.rules.has(ASKING)) return withoutPost(ctx, endpoint);
  const line: Line = { at: endpoint, moved: false };
  try {
    return await currentExchange(ctx, line) ?? await olderExchange(ctx, line);
  } catch (error) {
    if (error instanceof NotAskedError) return { kind: 'not-asked', why: `was not asked: ${error.message}` };
    throw error;
  }
});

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

const plainPathOf = ({ pathname }: URL): string => pathname.replace(/\/$/, '');

// a bare `url` is often the website of the server's maker
function isHome(ctx: SiteContext, address: string, base: string): boolean {
  const [url, site] = [URL.parse(address, base), new URL(ctx.site)];
  return url !== null && sameHostname(url.hostname, site.hostname) && url.port === site.port
    && plainPathOf(url) === plainPathOf(site) && url.search === '';
}

/** Where a card says that its server answers, or null when it names no place. */
export function placeOfCard(ctx: SiteContext, { url: base, value }: McpCard): Place | null {
  const { remotes, transport, packages } = value;
  const listed: unknown[] = Array.isArray(remotes) ? remotes.slice(0, REMOTES) : [];
  const places = listed.flatMap((remote) => (isObject(remote) && isText(remote['url'])
    ? [remotePlace(ctx, { ...remote, url: remote['url'] }, base)] : []));
  const older = isObject(transport) ? transport : { type: transport };
  const address = [older['endpoint'], older['url'], value['endpoint'], value['serverUrl']].find(isText)
    ?? (isText(value['url']) && !isHome(ctx, value['url'], base) ? value['url'] : undefined);
  if (places.length === 0 && address !== undefined) places.push(placeAt(ctx, address, base, older['type']));
  const best = places.find(({ endpoint, transport: by }) => endpoint !== null && by === 'http')
    ?? places.find(({ endpoint }) => endpoint !== null) ?? places[0];
  if (best !== undefined) return best;
  return older['type'] === 'stdio' || (Array.isArray(packages) && packages.length > 0)
    ? { endpoint: null, transport: 'http', held: { why: 'the server runs on the machine of its caller', fault: false } } : null;
}

type Found = McpCard | { none: string };

const CARD_NAME = /^(server-card(\.json)?|mcp\.json)$/i;
const ACCEPT_CARD = `${CARD_TYPE}, application/json;q=0.9`;

// throws as `readWhole` does
async function cardAt(ctx: SiteContext, address: string, guessed?: true): Promise<Found> {
  const file = jsonObjectOf(await (guessed ? readFile(ctx, address, ACCEPT_CARD)
    : readWhole(ctx, address, { known: CARD_NAME, accept: ACCEPT_CARD })));
  if ('none' in file) return { none: `${cut(address)} ${file.none}` };
  return isCard(file.value) ? { url: file.response.finalUrl, value: file.value } : { none: `${cut(address)} is not a server card` };
}

// at an address that the site did not name, so its server may give any address the same answer
async function guessedCard(ctx: SiteContext, address: string): Promise<Found> {
  const found = await cardAt(ctx, address, true);
  if ('none' in found) return found;
  try {
    const beside = await cardAt(ctx, new URL(MISSING_PATH, address).href, true);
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

// The server that a card is of. A file with no place of its own can hold a list of servers instead.
function serversOf(ctx: SiteContext, card: McpCard, from: string): McpServer[] {
  const place = placeOfCard(ctx, card);
  const list = card.value['servers'];
  const listed = place !== null || !Array.isArray(list) ? [] : list.slice(0, MOST).flatMap((value: unknown) => {
    const inner = isObject(value) ? { url: card.url, value } : null;
    const at = inner === null ? null : placeOfCard(ctx, inner);
    return at === null ? [] : [{ ...at, from, card: inner, noCard: null }];
  });
  return listed.length > 0 ? listed : [{ ...place ?? NOWHERE, from, card, noCard: null }];
}

// the servers of a catalog's entry
async function entryServers(ctx: SiteContext, { url, data }: { url: string | null; data: Json | null }, catalog: string): Promise<McpServer[]> {
  const without = (why: string, sure = true): McpServer[] =>
    [{ ...NOWHERE, from: 'the AI catalog', card: null, noCard: { why, sure } }];
  let card: Found;
  if (data !== null && isCard(data)) card = { url: catalog, value: data };
  else if (url === null) return without('its entry in the AI catalog holds no card');
  else {
    try {
      card = await cardAt(ctx, url);
    } catch (error) {
      if (error instanceof NotReadError) return without(error.message, false);
      throw error;
    }
  }
  return 'none' in card ? without(card.none) : serversOf(ctx, card, 'the AI catalog');
}

const siteLink = (site: string, { hostname, pathname }: URL): boolean =>
  (bare(hostname) === site || hostname.endsWith(`.${site}`)) && (/\/mcp\/?$/i.test(pathname) || hostname.startsWith('mcp.'));

const bareAddress = (address: string): string => plainAddress(address).replace(/^https?:/, '');

// The address of a link when it answers a GET as an MCP endpoint does and not as a web page. Of the
// redirects, only one that changes no more than the closing slash or the scheme is followed.
async function endpointBehind(ctx: SiteContext, link: string): Promise<string | null> {
  let response = await getAt(ctx, link);
  const location = isRedirect(response.status) ? response.headers.get('location') : null;
  const to = location === null ? null : URL.parse(location, link)?.href ?? null;
  if (to !== null && bareAddress(to) === bareAddress(link)) response = await getAt(ctx, to);
  requireAnswer(response);
  if (typeOf(response) === 'text/html') return null;
  return streams(response) || [400, 401, 405, 406].includes(response.status) ? response.url : null;
}

// a page behind a password also answers 401, and names another way to sign in
const isMcp = (answer: McpAnswer): boolean => ['tools', 'no-tools', 'sse'].includes(answer.kind)
  || (answer.kind === 'sign-in' && (answer.challenge === '' || /(^|[\s,])(bearer|dpop)(?![^\s,])/i.test(answer.challenge)));

/** `doubtful`: the first linked address that may be a server but was not asked, and why. */
export interface McpSurvey {
  servers: McpServer[];
  failed: Failed;                                       // a file that was not asked for is none that failed
  unasked: boolean;                                     // whether there was one, which may name a server or be a card
  doubtful: string | null;
}

/** Why a site is not judged that has no server. */
export const noServer = ({ doubtful }: McpSurvey): string => doubtful ?? 'the site shows no sign of an MCP server';

/** The site's MCP servers, the first 3, and the first file or address that could not be read. */
export const mcpServers = perRun(async (ctx): Promise<McpSurvey> => {
  const servers: McpServer[] = [];
  let doubtful = null as string | null;       // set in a function below
  let unasked = false;
  const failures: unknown[] = [];
  const attempt = async (work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      if (error instanceof NotReadError) unasked = true;
      else failures.push(error);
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
      await attempt(async () => (await entryServers(ctx, entry, catalog.finalUrl)).forEach(add));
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
      serversOf(ctx, card, address).forEach(add);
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
    const home = await homeIfPage(ctx);
    if (home !== null) links.push(...pageLinks(home.root, new URL(home.url)).pages.map((link) => link.url.href));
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
      let endpoint: string | null;
      try {
        endpoint = await endpointBehind(ctx, link);
      } catch (error) {
        if (!(error instanceof NotAskedError)) throw error;
        doubtful ??= `${cut(link)} may be an MCP server: it was not asked: ${error.message}`;
        return;
      }
      if (endpoint === null) return;
      const answer = await askMcp(ctx, endpoint);
      if (isMcp(answer)) {
        const transport = answer.kind === 'sse' ? 'sse' : 'http';
        await addWithout({ endpoint, transport, held: null }, 'a link of the home page or llms.txt');
      } else if (answer.kind === 'not-asked') doubtful ??= `${cut(endpoint)} may be an MCP server: ${answer.why}`;
    });
  }
  return { servers, failed: failures.length === 0 ? null : { error: failures[0] }, unasked, doubtful };
});
