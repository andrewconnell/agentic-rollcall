// What several checks of the agent-payment rules read: the files that a site
// publishes for those protocols, and whether its pages show a store. The reader
// of the agent card is small on purpose, and may be merged with #48's.
import { setImmediate as eventsAnswered } from 'node:timers/promises';
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { bare, sameHostname } from './access.ts';
import {
  cut, elements, isHidden, isHtml, MISSING_PATH, oneLine, parseHtml, readJson, reasonOf, requireAnswer, tagOf, typeOf, visibleText, type Finding, type SiteContext,
} from './check.ts';
import { readAddress, readFile } from './files.ts';
import type { Fetched } from './fetcher.ts';
import { microdataTypes, readJsonLd } from './json-ld.ts';
import { textOf } from './labels.ts';
import { pageKind } from './page-kind.ts';

/** The JSON object of a well-known file, or why there is none. */
export type Published =
  | { url: string; response: Fetched; json: Record<string, unknown> }
  // unsure: something may be there that could not be read; broken: by its type or its ends it is JSON, which cannot be parsed
  | { url: string; none: string; unsure: boolean; broken: boolean };

/** The file at `path`, when it is a JSON object that `isKind` accepts. Throws as `readFile` does. */
export async function publishedJson(
  ctx: SiteContext, path: string, isKind: (json: Record<string, unknown>) => boolean,
): Promise<Published> {
  const response = await readFile(ctx, path);
  const { url, status, body } = response;
  const none = (why: string, unsure = false, broken = false): Published => ({ url, none: why, unsure, broken });
  // some servers refuse every address that starts with a dot, so this shows no absence
  if (status !== 200) return none(`answered ${status}`, status === 401 || status === 403);
  if (isHtml(response)) return none('is HTML, not a JSON file');
  const read = readJson(response);
  if (read === null) {
    const text = body.trim();
    const opens = text.startsWith('{');   // so can a text, such as a template's
    return none('is not valid JSON', opens, opens && (text.endsWith('}') || /[/+]json$/.test(typeOf(response))));
  }
  return isObject(read.value) && isKind(read.value)
    ? { url, response, json: read.value } : none('is JSON, but not of this kind');
}

// an incomplete file is of its kind: the checks say what it lacks
const isAcp = (json: Record<string, unknown>): boolean => isObject(json['protocol'])
  || (typeof json['api_base_url'] === 'string' && isObject(json['capabilities']));

const isUcp = ({ ucp }: Record<string, unknown>): boolean => isObject(ucp);

const isAgentCard = (json: Record<string, unknown>): boolean =>
  typeof json['name'] === 'string' && (Array.isArray(json['skills']) || isObject(json['capabilities']));

export const readAcp = (ctx: SiteContext): Promise<Published> => publishedJson(ctx, '/.well-known/acp.json', isAcp);

export const readUcp = (ctx: SiteContext): Promise<Published> => publishedJson(ctx, '/.well-known/ucp', isUcp);

const MOST_ADDRESSES = 100;

/**
 * The API addresses that the ACP and UCP files name, as `api_base_url` or
 * `endpoint`, or null when one of the files may be there and could not be read,
 * or names too many. The fetcher keeps both files for the run. Never throws.
 */
export async function apiAddresses(ctx: SiteContext): Promise<URL[] | null> {
  const found = new Map<string, URL>();
  const both = await Promise.all([readAcp, readUcp].map((read) => read(ctx).catch(() => null)));
  for (const read of both) {
    if (read === null || ('none' in read && read.unsure)) return null;
    if ('none' in read) continue;
    // a list of its own, as a file can nest deeper than a call stack
    const left: unknown[] = [read.json];
    while (left.length > 0) {
      if (found.size > MOST_ADDRESSES) return null;
      const value = left.pop();
      if (typeof value !== 'object' || value === null) continue;
      for (const [key, under] of Object.entries(value)) {
        const url = (key === 'api_base_url' || key === 'endpoint') && typeof under === 'string'
          ? URL.parse(under, ctx.site) : null;
        if (url !== null) found.set(url.href, url);
        left.push(under);
      }
    }
  }
  return [...found.values()];
}

/** The agent card, at its path or at the older one. */
export async function readAgentCard(ctx: SiteContext): Promise<Published> {
  const card = await publishedJson(ctx, '/.well-known/agent-card.json', isAgentCard);
  if ('json' in card) return card;
  const older = await publishedJson(ctx, '/.well-known/agent.json', isAgentCard);
  return 'json' in older ? older : card;
}

/** Whether a value is a version as ACP and UCP write it, `YYYY-MM-DD`. */
export const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const strings = (value: unknown): string[] => listOf(value).filter((each) => typeof each === 'string');

/** `capabilities.services` of an ACP discovery document. */
export function acpServices({ capabilities }: Record<string, unknown>): string[] {
  return isObject(capabilities) ? strings(capabilities['services']) : [];
}

/** The names of a UCP profile's capabilities: the keys of an object, or since older versions the names in a list. */
export function ucpCapabilities({ ucp }: Record<string, unknown>): string[] {
  const capabilities = isObject(ucp) ? ucp['capabilities'] : undefined;
  if (isObject(capabilities)) return Object.keys(capabilities);
  return strings(listOf(capabilities).map((each) => (isObject(each) ? each['name'] : undefined)));
}

// broken: it gives roles, and they are no list of names
export type Ap2 = { uri: string; roles: string[] | null; broken: boolean };

const AP2_PATH = /^\/google-agentic-commerce\/ap2(\/|$)/i;

function isAp2(uri: string): boolean {
  const url = URL.parse(uri);
  if (url === null || !['http:', 'https:'].includes(url.protocol)) return false;
  return sameHostname(url.hostname, 'ap2-protocol.org')
    || (sameHostname(url.hostname, 'github.com') && AP2_PATH.test(url.pathname));
}

/** The AP2 extensions that an agent card declares. */
export function ap2Extensions({ capabilities }: Record<string, unknown>): Ap2[] {
  const found: Ap2[] = [];
  for (const entry of listOf(isObject(capabilities) ? capabilities['extensions'] : undefined)) {
    const uri = isObject(entry) ? entry['uri'] : entry;
    if (typeof uri !== 'string' || !isAp2(uri)) continue;
    const params = isObject(entry) ? entry['params'] : undefined;
    const roles = isObject(params) ? params['roles'] : undefined;
    const names = Array.isArray(roles) ? strings(roles) : null;
    found.push({ uri, roles: names, broken: roles != null && (names === null || names.length === 0) });
  }
  return found;
}

/** Whether a UCP profile has the AP2 mandate capability, whose namespace changed between versions. */
export const hasAp2Mandate = (ucp: Record<string, unknown>): boolean =>
  ucpCapabilities(ucp).some((name) => name.slice(name.lastIndexOf('.') + 1) === 'ap2_mandate');

/** Whether a URL is http(s) on the site's host, with or without `www.`, or on a subdomain of it. */
export function onSite(url: URL, site: string): boolean {
  if (!['http:', 'https:'].includes(url.protocol)) return false;
  const host = new URL(site).hostname;
  return sameHostname(url.hostname, host) || url.hostname.endsWith(`.${bare(host)}`);
}

// ---- The signs of a store ----

export const NO_STORE = 'no sign of a store: that takes a product with an offer and a cart on the scanned pages';

const MOST_PAGES = 50;       // of the run's pages, beside the home page

const STORE_TYPES: ReadonlySet<string> = new Set(['Product', 'ProductGroup', 'ProductModel', 'IndividualProduct']);
// what a software company puts on its pricing page, with or without a product type beside it
const NOT_GOODS: ReadonlySet<string> = new Set([
  'SoftwareApplication', 'WebApplication', 'MobileApplication', 'VideoGame', 'Service',
]);
const OFFER_TYPES = ['Offer', 'AggregateOffer'];

const CART_WORDS: ReadonlySet<string> = new Set([
  'cart', 'basket', 'bag', 'checkout', 'warenkorb', 'panier', 'carrito', 'cesta', 'carrello', 'winkelwagen', 'carrinho',
]);
const FORM_SEGMENTS = ['cart', 'basket', 'cart.php'];
const BUY_TEXTS: ReadonlySet<string> = new Set([
  'add to cart', 'add to bag', 'add to basket', 'in den warenkorb', 'ajouter au panier', 'añadir al carrito',
  'aggiungi al carrello', 'in winkelwagen', 'adicionar ao carrinho', 'カートに入れる', '加入购物车', '加入購物車',
]);

/** A path's segments in lower case. */
const segmentsOf = (path: string): string[] => path.toLowerCase().split('/').filter((segment) => segment !== '');

// whether a segment names a cart or a checkout, with or without an ending
const isCartSegment = (segment: string): boolean =>
  CART_WORDS.has(segment.toLowerCase().replace(/\.(html?|php|aspx)$/, ''));

const LANGUAGE = /^[a-z]{2}([-_][a-z]{2,4})?$/;
const SHOP: ReadonlySet<string> = new Set(['shop', 'store']);

// what stands around the word for a cart in the text of its link, such as `View your cart (2 items)`
const AROUND_CART: ReadonlySet<string> = new Set(['shopping', 'view', 'open', 'show', 'go', 'to', 'the', 'my', 'your', 'item', 'items']);

function isCartText(text: string): boolean {
  const words = text.toLowerCase().split(/[^\p{L}]+/u).filter((word) => word !== '' && !AROUND_CART.has(word));
  return words.length > 0 && words.every((word) => CART_WORDS.has(word));
}

// The whole path is the word for a cart, after at most a language and a shop.
// A deeper address is a topic or a product of that name, and a checkout alone is
// also where a plan of software is bought. A `/bag` without a shop before it can
// be a page about bags, so there the link has to say that it is a cart.
function isCartLink(url: URL, link: HTMLElement): boolean {
  const segments = segmentsOf(url.pathname);
  if (LANGUAGE.test(segments[0] ?? '')) segments.shift();
  const shop = SHOP.has(segments[0] ?? '');
  if (shop) segments.shift();
  const [segment = ''] = segments;
  if (segments.length !== 1 || !isCartSegment(segment) || /^checkout(\.|$)/.test(segment)) return false;
  // a link in a link is read for itself, so that no text is read twice
  return shop || !/^(bag|basket)(\.|$)/.test(segment)
    || isCartText(textOf(link, { skips: (under) => under !== link && tagOf(under) === 'a' }));
}

// the attribute by which an element leads somewhere
const LEADS: ReadonlyMap<string, string> = new Map([['form', 'action'], ['a', 'href']]);

// the address an attribute names, or null for none that can be read
function addressOf(element: HTMLElement, name: string, base: string): URL | null {
  const value = element.getAttribute(name)?.trim();
  return value ? URL.parse(value, base) : null;
}

// all under the elements that `holds` names, each walked once
function within(found: HTMLElement[], holds: (element: HTMLElement) => boolean): Set<HTMLElement> {
  const under = new Set<HTMLElement>();
  for (const element of found) {
    if (under.has(element) || !holds(element)) continue;
    for (const each of elements(element)) under.add(each);
  }
  return under;
}

function hasCart(root: HTMLElement, base: string): boolean {
  const host = new URL(base).hostname;
  // a form or a link that leads to another host, with what it holds, is that host's: a shop on a
  // subdomain does not make the host that links to it a store
  const elsewhere = (element: HTMLElement): boolean => {
    const attribute = LEADS.get(tagOf(element));
    const url = attribute === undefined ? null : addressOf(element, attribute, base);
    // `javascript:` leads nowhere else
    return url !== null && ['http:', 'https:'].includes(url.protocol) && !sameHostname(url.hostname, host);
  };
  const found = elements(root, elsewhere);
  // what holds `add to cart` in a link is a way to another page, unless a form holds it too
  const linked = within(found, (element) => tagOf(element) === 'a' && element.hasAttribute('href'));
  const formed = within(found, (element) => tagOf(element) === 'form');
  return found.some((element) => {
    if (element.getAttribute('name')?.toLowerCase() === 'add-to-cart') return formed.has(element) || !linked.has(element);
    const tag = tagOf(element);
    if (tag === 'form') {
      const url = addressOf(element, 'action', base);
      return url !== null && segmentsOf(url.pathname).some((segment) => FORM_SEGMENTS.includes(segment));
    }
    if (tag === 'a') {
      const url = addressOf(element, 'href', base);
      return url !== null && isCartLink(url, element);
    }
    // A button alone can be a demonstration of a script. One in a button is read for itself, so that no text is
    // read twice
    return tag === 'button' && formed.has(element) && BUY_TEXTS.has(oneLine(visibleText(element, {
      skips: (under) => under !== element && tagOf(under) === 'button',
    })).toLowerCase());
  });
}

const PRICES: ReadonlySet<string> = new Set(['product:price:amount', 'og:price:amount']);

// `og:type` alone says nothing of a sale
const hasPrice = (root: HTMLElement): boolean => elements(root, isHidden).some((element) => tagOf(element) === 'meta'
  && PRICES.has((element.getAttribute('property') ?? element.getAttribute('name') ?? '').trim().toLowerCase())
  && (element.getAttribute('content') ?? '').trim() !== '');

function hasProduct(url: string, response: Fetched, root: HTMLElement): boolean {
  const { entities } = readJsonLd(root, response.finalUrl);
  const microdata = microdataTypes(root);
  // a page about software can mark the same thing as a product beside it, so none of it counts as goods
  if ([...microdata, ...entities.flatMap(({ types }) => types)].some((type) => NOT_GOODS.has(type))) return false;
  if (entities.some(({ types, properties }) => types.some((type) => STORE_TYPES.has(type))
    && [properties['offers'], properties['hasVariant']].flat().some(isObject))) return true;
  if ([...STORE_TYPES].some((type) => microdata.has(type)) && OFFER_TYPES.some((type) => microdata.has(type))) {
    return true;
  }
  return pageKind({ url, response, html: root })?.kind === 'product' && hasPrice(root);
}

// all pages up to the most, else as many spread over them
const sample = (pages: string[]): string[] => (pages.length <= MOST_PAGES
  ? pages : Array.from({ length: MOST_PAGES }, (_, i) => pages[Math.floor(i * pages.length / MOST_PAGES)]!));

async function findStore({ site, fetcher, pages }: SiteContext): Promise<string | null> {
  const host = new URL(site).hostname;
  let product: string | null = null;
  let cart: string | null = null;
  let failure: string | null = null;
  let read = 0;
  for (const url of new Set([site, ...sample(pages)])) {
    let response: Fetched;
    try {
      response = await fetcher.get(url);
      requireAnswer(response);
    } catch (error) {
      failure ??= reasonOf(error);
      continue;
    }
    const { finalUrl } = response;
    if (response.status !== 200 || response.truncated || !isHtml(response)) continue;
    if (!sameHostname(new URL(finalUrl).hostname, host)) continue;   // a redirect to a subdomain, too
    read += 1;
    const root = parseHtml(response.body);
    if (product === null && hasProduct(url, response, root)) product = cut(finalUrl);
    if (cart === null && hasCart(root, finalUrl)) cart = cut(finalUrl);
    if (product !== null && cart !== null) return `a product with an offer on ${product}, a cart on ${cart}`;
    await eventsAnswered();   // parsing keeps the thread busy
  }
  if (read === 0 && failure !== null) throw new Error(failure);
  return null;
}

const stores = new WeakMap<SiteContext, Promise<string | null>>();

/**
 * Why the site is a store, or null. It takes both a product with an offer and a
 * cart on the site's own host, on the home page and at most 50 of the run's pages.
 * Worked out once for a run. Throws when no page could be read.
 */
export function storeSigns(ctx: SiteContext): Promise<string | null> {
  let signs = stores.get(ctx);
  if (signs === undefined) {
    signs = findStore(ctx);
    stores.set(ctx, signs);
  }
  return signs;
}

// whether the site gives such a text where there is nothing; unknown counts as yes
async function answersAlike(ctx: SiteContext, url: string): Promise<boolean> {
  try {
    const [file, missing] = await Promise.all([url, MISSING_PATH].map((each) => readAddress(ctx, each, { guessed: true })));
    requireAnswer(missing!);
    return missing!.body === file!.body || (missing!.status === 200 && missing!.body.trimStart().startsWith('{'));
  } catch {
    return true;
  }
}

/**
 * The verdict on a file of a commerce protocol that was not found. A store need
 * not support a protocol, and a platform can hold the file for its sellers, so
 * only a file that is there and broken fails. Throws as `storeSigns` does.
 */
export async function missingFile(
  ctx: SiteContext, { url, none, broken }: Extract<Published, { none: string }>,
): Promise<Finding> {
  const signs = await storeSigns(ctx);
  if (signs === null) return { status: 'skip', message: NO_STORE };
  const fails = broken && !await answersAlike(ctx, url);
  return { status: fails ? 'fail' : 'warn', message: `${url} ${none}, and the site is a store: ${signs}` };
}
