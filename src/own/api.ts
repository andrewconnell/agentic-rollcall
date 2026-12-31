// Whether a site has an API, where its description is and where it answers.
// Surveyed once for a run, for the checks of the API.
import { isObject } from '../adapters/shared.ts';
import { sameHostname } from './access.ts';
import { aiCatalog, poppy, poppyApis } from './agent-files.ts';
import {
  cut, homeIfPage, isHtml, jsonObjectOf, oneLine, parseHtml, perRun, reasonOf, typeOf, type Failed, type JsonFile, type SiteContext,
} from './check.ts';
import { NotReadError, readAddress, readFile, readWhole } from './files.ts';
import { ownSite } from './developer.ts';
import { homeRelLinks, pageLinks, plainAddress, type PageLink } from './links.ts';
import { mayAsk } from './local.ts';
import { isYaml, parseOpenApi, type OpenApi } from './openapi.ts';
import { refusalOfFile } from './refusal.ts';

const CATALOG = '/.well-known/api-catalog';
const GUESSES = [
  '/openapi.json', '/openapi.yaml', '/.well-known/openapi.json', '/api/openapi.json', '/v1/openapi.json',
  '/docs/openapi.json', '/swagger.json', '/v3/api-docs',
];
const FILE = /(openapi|swagger)\.(json|ya?ml)$/i;             // at the end of the address of a link
const NAME = /^(openapi|swagger)\.(json|ya?ml)$/i;            // the whole name
// a page of documentation is only a place to look, so its address is held to the words of a file
const refusal = (url: URL): string | null => refusalOfFile(url, (name) => NAME.test(name));
const LABELS = new Set(['api', 'api docs', 'api reference', 'api documentation', 'rest api', 'public api', 'developer api']);
const NAMED = 5;           // addresses that the site names, read for a document
const YAML = 3;            // files that are read as YAML: a broken one can hold the thread for seconds
const LISTED = 200;        // entries of the catalog, and of one of its relations
const DOCS = 2;            // pages of documentation, read for a link to a document
const LINKED = 3;          // of their links, read
const BASES = 5;
// the relations of a linkset that say something of an API
const DESCRIBING = ['service-desc', 'service-doc', 'service-meta', 'status'];

export interface ApiCatalog { url: string; type: string; apis: Array<{ address: string; descriptions: string[] }>; shaped: boolean }
export interface ApiSite {
  document: OpenApi | null;
  // `/openapi.json` when the document is another, as it can say what is paid; `unread` when that is not known
  beside: OpenApi | { unread: string } | null;
  other: string | null;                  // a description that is or may be there but was not read as OpenAPI, and why
  // Addresses of the API, no closing slash. `stated`: the site names it, and it is not only where the
  // document is, which stands for a server that the document leaves out
  bases: Array<{ url: string; apart: boolean; stated: boolean }>;
  sign: { strong: boolean; why: string } | null;        // what shows that the site has an API
  catalog: ApiCatalog | { none: string; unread?: { error: unknown } };    // unread: it could not be asked
  failed: Failed;                        // the first file or address that could not be read
}

interface Catalog { catalog: ApiSite['catalog']; described: string[]; documented: string[] }

// ---- The API catalog ----

// the targets of a relation, which should be a list of objects with `href`
function targets(value: unknown, base: string): { urls: string[]; shaped: boolean } {
  if (value === undefined) return { urls: [], shaped: true };
  const listed: unknown[] = Array.isArray(value) ? value.slice(0, LISTED) : [value];
  let shaped = Array.isArray(value);
  const urls = listed.flatMap((each) => {
    const href = isObject(each) ? each['href'] : each;
    if (!isObject(each) || typeof href !== 'string') shaped = false;
    const url = typeof href === 'string' ? URL.parse(href, base) : null;
    return url === null ? [] : [url.href];
  });
  return { urls, shaped };
}

async function readCatalog(ctx: SiteContext): Promise<Catalog> {
  const address = new URL(CATALOG, ctx.site).href;
  const found: Catalog = { catalog: { none: '' }, described: [], documented: [] };
  let file: JsonFile;
  try {
    file = jsonObjectOf(await readFile(ctx, address, 'application/linkset+json, application/json;q=0.9'));
  } catch (error) {
    return { ...found, catalog: { none: `${address} could not be read`, unread: { error } } };
  }
  if ('none' in file) return { ...found, catalog: { none: `${address} ${file.none}` } };
  const { linkset } = file.value;
  if (!Array.isArray(linkset)) return { ...found, catalog: { none: `${address} has no linkset` } };
  const { finalUrl } = file.response;
  // by address: a catalog can name one API as an item and again as a context of its own
  const apis = new Map<string, { address: string; descriptions: Set<string> }>();
  const add = (address: string, descriptions: string[]): void => {
    const key = plainAddress(address);
    const api = apis.get(key) ?? { address, descriptions: new Set<string>() };
    apis.set(key, api);
    for (const description of descriptions) api.descriptions.add(description);
  };
  let shaped = true;
  for (const context of linkset.slice(0, LISTED) as unknown[]) {
    if (!isObject(context)) {
      shaped = false;
      continue;
    }
    const read = (relation: string): string[] => {
      const { urls, shaped: well } = targets(context[relation], finalUrl);
      shaped &&= well;
      return urls;
    };
    for (const item of read('item')) add(item, []);
    const [descriptions = [], documents = []] = DESCRIBING.map(read);
    found.described.push(...descriptions);
    found.documented.push(...documents);
    const { anchor } = context;
    const url = typeof anchor === 'string' && DESCRIBING.some((relation) => context[relation] !== undefined)
      ? URL.parse(anchor, finalUrl) : null;
    if (url !== null) add(url.href, descriptions);
  }
  const listed = [...apis.values()].map(({ address: at, descriptions }) => ({ address: at, descriptions: [...descriptions] }));
  return { ...found, catalog: { url: file.url, type: typeOf(file.response), apis: listed, shaped } };
}

// ---- The home page ----

interface Home { described: string[]; files: string[]; label: string | null }

const bare = (hostname: string): string => hostname.replace(/^www\./, '');

// a link that calls itself the API and leads to the site or one of its subdomains
function labelled(ctx: SiteContext, links: PageLink[]): string | null {
  const site = bare(new URL(ctx.site).hostname);
  const link = links.find(({ url, text }) => LABELS.has(oneLine(text))
    && (bare(url.hostname) === site || url.hostname.endsWith(`.${site}`)));
  return link?.url.href ?? null;
}

async function readHome(ctx: SiteContext): Promise<Home> {
  // an API's own host can answer with data, whose headers still name a description
  const page = await homeIfPage(ctx);
  const links = await homeRelLinks(ctx);
  const pages = page === null ? [] : pageLinks(page.root, new URL(page.url)).pages;
  // a page links the specs of others too, such as an example, which says nothing of this site
  const own = pages.filter(({ url }) => FILE.test(url.pathname) && ownSite(url.hostname, new URL(ctx.site).hostname));
  return {
    described: links.filter(({ rels }) => rels.includes('service-desc')).map(({ url }) => url),
    files: own.map(({ url }) => url.href),
    label: labelled(ctx, pages),
  };
}

// ---- The addresses that the files of the site name ----

async function catalogued(ctx: SiteContext): Promise<string[]> {
  const catalog = await aiCatalog(ctx);
  return 'none' in catalog ? [] : catalog.entries
    .filter(({ type }) => type.toLowerCase().includes('openapi'))
    .flatMap(({ url }) => (url === null ? [] : [url]));
}

async function listedByPoppy(ctx: SiteContext): Promise<string[]> {
  const file = await poppy(ctx);
  return 'none' in file ? [] : poppyApis(file.value).filter(({ type }) => type.toLowerCase() === 'openapi')
    .flatMap(({ url }) => URL.parse(url, file.finalUrl)?.href ?? []);
}

// ---- The document ----

// `large`: too much to read; `closed`: that, or it takes a sign-in, so there may be a document
interface Read { document: OpenApi | null; other: string | null; large?: true; closed?: true }

// how many YAML files each run may still read
const yamlLeft = new WeakMap<SiteContext, number>();

// what one address holds. Throws when it could not be read
async function documentAt(ctx: SiteContext, address: string, guessed?: true): Promise<Read> {
  const response = await (guessed ? readFile(ctx, address) : readWhole(ctx, address, { known: NAME }));
  const { status, finalUrl } = response;
  if (status === 401 || status === 403) return { document: null, other: `${address} answered ${status}`, closed: true };
  if (status !== 200) return { document: null, other: null };
  // markup can hold a line that starts as a description in YAML does
  if (isHtml(response) || response.body.trimStart().startsWith('<')) return { document: null, other: isHtml(response) ? null : `${address} is not an OpenAPI document` };
  if (isYaml(response.body)) {
    const left = yamlLeft.get(ctx) ?? YAML;
    if (left === 0) return { document: null, other: `${address} was not read: Rollcall reads at most ${YAML} YAML files of a site`, large: true, closed: true };
    yamlLeft.set(ctx, left - 1);
  }
  let document: OpenApi | null;
  try {
    document = parseOpenApi(finalUrl, response.body);
  } catch (error) {
    return { document: null, other: reasonOf(error), large: true, closed: true };       // it throws for nothing else
  }
  return { document, other: document !== null ? null : `${address} is not an OpenAPI document` };
}

async function namedDocument(ctx: SiteContext, named: string[]): Promise<Read & { failed: Failed }> {
  let other: string | null = null;
  let failed: Failed = null;
  for (const address of named) {
    try {
      const read = await documentAt(ctx, address);
      if (read.document !== null) return { document: read.document, other, failed };
      other ??= read.other;
    } catch (error) {
      if (error instanceof NotReadError) other ??= error.message;
      else failed ??= { error };
    }
  }
  return { document: null, other, failed };
}

// A guessed address that fails says nothing: many sites answer 500 for what
// they do not have. A YAML document too large to read is one all the same.
async function guessedDocument(ctx: SiteContext): Promise<{ document: OpenApi | null; failed: Failed; large: string | null }> {
  let failed: Failed = null;
  let large: string | null = null;
  for (const path of GUESSES) {
    try {
      const read = await documentAt(ctx, new URL(path, ctx.site).href, true);
      if (read.document !== null) return { document: read.document, failed, large };
      if (read.large) large ??= read.other;
    } catch (error) {
      failed ??= { error };
    }
  }
  return { document: null, failed, large };
}

// Documentation often links its own description, at an address that no guess
// finds. Such a page is only a place to look: what it lacks says nothing.
async function documentedDocument(ctx: SiteContext, pages: string[]): Promise<OpenApi | null> {
  const own = (address: string): URL | null => {
    const url = mayAsk(ctx, address);
    return url !== null && ownSite(url.hostname, new URL(ctx.site).hostname) && refusal(url) === null ? url : null;
  };
  const files: string[] = [];
  for (const page of [...new Set(pages)].filter((each) => own(each) !== null).slice(0, DOCS)) {
    try {
      const response = await readAddress(ctx, page, { page: true });
      if (response.status !== 200 || response.truncated || !isHtml(response)) continue;
      const links = pageLinks(parseHtml(response.body), new URL(response.finalUrl)).pages;
      files.push(...links.filter(({ url }) => FILE.test(url.pathname) && own(url.href) !== null).map(({ url }) => url.href));
    } catch {
      // nothing to find there
    }
  }
  for (const file of [...new Set(files)].slice(0, LINKED)) {
    try {
      const { document } = await documentAt(ctx, file);
      if (document !== null) return document;
    } catch {
      // nor here
    }
  }
  return null;
}

// ---- Where the API answers ----

function trimmed(url: URL): string {
  const path = url.pathname;
  let end = path.length;
  while (path[end - 1] === '/') end -= 1;
  return `${url.origin}${path.slice(0, end)}`;
}

// the literal segments that start every path of the document, the last one of each left out
function shared(root: Record<string, unknown>): string {
  let common: string[] | null = null;
  for (const path of isObject(root['paths']) ? Object.keys(root['paths']) : []) {
    if (!path.startsWith('/')) continue;
    const segments = path.split('/').filter((segment) => segment !== '').slice(0, -1);
    const before: string[] = common ?? segments;
    let same = 0;
    while (same < before.length && before[same] === segments[same] && !before[same]!.includes('{')) same += 1;
    common = before.slice(0, same);
  }
  return (common ?? []).join('/');
}

function basesOf(ctx: SiteContext, document: OpenApi | null, catalog: ApiSite['catalog']): ApiSite['bases'] {
  const found = new Map<string, boolean>();           // by address, whether it is stated
  const add = (address: string, stated: boolean): void => {
    found.set(address, stated || found.get(address) === true);
  };
  if (document !== null) {
    const path = shared(document.root);
    for (const server of document.servers) {
      const url = mayAsk(ctx, server);
      if (url !== null) add(path === '' ? trimmed(url) : `${trimmed(url)}/${path}`, document.stated);
    }
  }
  if (!('none' in catalog)) {
    for (const { address } of catalog.apis) {
      const url = mayAsk(ctx, address);
      if (url !== null) add(trimmed(url), true);
    }
  }
  const site = new URL(ctx.site);
  return [...found].slice(0, BASES).map(([address, stated]) => {
    const url = new URL(address);
    const apart = url.pathname !== '/' || !sameHostname(url.hostname, site.hostname) || url.port !== site.port;
    return { url: address, apart, stated };
  });
}

// ---- The survey ----

/**
 * What a check throws that needs the description when `failed` kept it from being read, for a skip:
 * `openapi-published` reports the error, and one file that fails need not fail every check of the API.
 */
export const notRead = ({ error }: Exclude<Failed, null>): NotReadError =>
  new NotReadError(`no description of an API was read: ${reasonOf(error)}`, { cause: error });

const settled = <T>(result: PromiseSettledResult<T>, otherwise: T): T =>
  (result.status === 'fulfilled' ? result.value : otherwise);

export const apiSite = perRun(async (ctx): Promise<ApiSite> => {
  const { catalog, described, documented } = await readCatalog(ctx);
  const [home, entries, listed] = await Promise.allSettled([readHome(ctx), catalogued(ctx), listedByPoppy(ctx)]);
  const page = settled(home, { described: [], files: [], label: null });
  const named = [...new Set([
    ...described, ...page.described, ...settled(entries, []), ...settled(listed, []), ...page.files,
  ])].slice(0, NAMED);

  let failed: Failed = 'none' in catalog ? catalog.unread ?? null : null;
  for (const result of [home, entries, listed]) {
    if (result.status === 'rejected') failed ??= { error: result.reason as unknown };
  }
  const read = await namedDocument(ctx, named);
  failed ??= read.failed;
  const guessed = read.document === null ? await guessedDocument(ctx) : null;
  const pages = [...documented, ...(page.label === null ? [] : [page.label])];
  const document = read.document ?? guessed!.document ?? await documentedDocument(ctx, pages);

  const why = (text: string) => ({ strong: true, why: text });
  const sign: ApiSite['sign'] = document !== null ? why(`${document.url} is an OpenAPI document`)
    : !('none' in catalog) && catalog.apis.length > 0 ? why(`the API catalog ${catalog.url} lists an API`)
      : named.length > 0 ? why(`${named[0]!} is named as a description of the API`)
        : guessed?.large ? { strong: false, why: guessed.large }
          : page.label === null ? null : { strong: false, why: `the home page links to ${page.label} as its API` };

  if (sign !== null) failed ??= guessed?.failed ?? null;
  const usual = new URL(GUESSES[0]!, ctx.site).href;
  const beside = document === null || document.url === usual ? null
    : await documentAt(ctx, usual, true).then(
      ({ document: found, closed, other }) => (closed ? { unread: other! } : found), (error: unknown) => ({ unread: reasonOf(error) }));
  return { document, beside, other: read.other ?? guessed?.large ?? null, bases: basesOf(ctx, document, catalog), sign, catalog, failed };
});
