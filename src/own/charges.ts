// What a site asks to be paid for: the answers 402 of its pages and operations,
// and the payment terms in its `/openapi.json`. Every request is a GET without a
// payment, which costs nothing: a server that charges answers 402. The reader of
// the OpenAPI document is small on purpose, and may be merged with #48's.
import { isObject } from '../adapters/shared.ts';
import { cut, readJson, reasonOf, requireAnswer, type SiteContext } from './check.ts';
import { sameHostname } from './access.ts';
import { apiAddresses, isCartSegment, onSite, publishedJson, type Published } from './commerce.ts';
import type { Fetched } from './fetcher.ts';

export interface Paywall { url: string; x402: 'terms' | 'incomplete' | null; mpp: boolean }   // one answer 402
export interface PaidOperation {
  name: string;                                          // `GET /reports`
  priced: boolean;                                       // has an `x-payment-info` object
  protocols: { x402: boolean; mpp: 'complete' | 'incomplete' | null };
  fault: string | null;                                  // what an incomplete MPP offer lacks
  offers: boolean;                                       // names MPP or holds offers, however short
  declares402: boolean;                                  // `responses` has a `402`
  answer: Paywall | number | null;                       // to a GET; the status when not 402; null when not asked or not answered
}
export interface Charges {
  paywalls: Paywall[];                                   // of pages and of operations
  document: { url: string; none: string | null; unsure: boolean };   // /openapi.json, as in Published
  operations: PaidOperation[];                           // those that are priced or declare a 402
  unread: string | null;                                 // the first reason why something was not read
  leftOut: string | null;                                // the first operation that is never asked for its address, and why
}

/** The most operations that are asked. */
export const MOST_ASKED = 5;
const MOST_OPERATIONS = 10_000;     // of a document, that are read
const MOST_OF_BASE = 2_000;         // characters of a server's URL, which every operation under it repeats

// ---- One answer 402 ----

// the x402 terms that a JSON value holds, or null when it is no x402
function termsOf(body: string): Paywall['x402'] {
  const value = readJson({ body } as Fetched)?.value;
  if (!isObject(value) || typeof value['x402Version'] !== 'number') return null;
  const accepts: unknown[] = Array.isArray(value['accepts']) ? value['accepts'] : [];
  return accepts.some((each) => isObject(each)
    && ['scheme', 'network', 'payTo'].every((key) => typeof each[key] === 'string')
    && ['amount', 'maxAmountRequired'].some((key) => typeof each[key] === 'string'))
    ? 'terms' : 'incomplete';
}

// version 2 sends the terms in a header, version 1 in the body
function x402Of({ headers, body }: Fetched): Paywall['x402'] {
  const header = headers.get('payment-required');
  if (header === null) return termsOf(body);
  const decoded = Buffer.from(header, 'base64').toString('utf8');
  return termsOf(decoded) ?? termsOf(body) ?? (readJson({ body: decoded } as Fetched) === null ? 'incomplete' : null);
}

// a challenge of the scheme `Payment` with a parameter, first or after another challenge
const MPP_CHALLENGE = /(?:^|,)\s*Payment +[\w.-]+\s*=/i;

/** What an answer asks to be paid, or null when its status is not 402. */
export function paywallOf(response: Fetched): Paywall | null {
  if (response.status !== 402) return null;
  return {
    url: response.finalUrl,
    x402: x402Of(response),
    mpp: MPP_CHALLENGE.test(response.headers.get('www-authenticate') ?? ''),
  };
}

// ---- The payment terms of an operation ----

type Terms = Pick<PaidOperation, 'protocols' | 'fault' | 'offers'>;

const hasText = (value: unknown): boolean => typeof value === 'string' && value !== '';
const AMOUNT = /^(0|[1-9]\d*)$/;
const NO_OFFERS = 'x-payment-info has no offers';

// what a Payment Discovery offer lacks, or null
function offerFault(offer: Record<string, unknown>): string | null {
  for (const key of ['intent', 'method']) if (!hasText(offer[key])) return `an offer has no ${key}`;
  if (!('amount' in offer)) return 'an offer has no amount';
  const { amount } = offer;
  return amount === null || (typeof amount === 'string' && AMOUNT.test(amount))
    ? null : 'an offer has an amount that is not a whole number';
}

function offerTerms(offers: unknown[], x402: boolean): Terms {
  const faults = offers.filter(isObject).map(offerFault);
  return faults.includes(null)
    ? { protocols: { x402, mpp: 'complete' }, fault: null, offers: true }
    : { protocols: { x402, mpp: 'incomplete' }, fault: faults[0] ?? NO_OFFERS, offers: true };
}

// Reads the two shapes of `x-payment-info`: offers, as one or a list, and a
// price with the protocols it is paid by.
function termsIn(info: Record<string, unknown>): Terms {
  const list: unknown[] = Array.isArray(info['protocols']) ? info['protocols'] : [];
  const named = new Map<string, unknown>();
  for (const entry of list) {
    if (typeof entry === 'string') named.set(entry.toLowerCase(), null);
    else if (isObject(entry)) for (const [key, value] of Object.entries(entry)) named.set(key.toLowerCase(), value);
  }
  const x402 = named.has('x402');
  if (Array.isArray(info['offers'])) return offerTerms(info['offers'], x402);
  if (named.has('mpp')) {
    const mpp = named.get('mpp');
    const price = info['price'];
    const lacks = (['method', 'intent'] as const).find((key) => !isObject(mpp) || !hasText(mpp[key]));
    const fault = lacks !== undefined ? `the mpp protocol has no ${lacks}`
      : isObject(price) && (price['amount'] != null || price['mode'] === 'dynamic') ? null
        : 'the operation has no price amount';
    return { protocols: { x402, mpp: fault === null ? 'complete' : 'incomplete' }, fault, offers: true };
  }
  if (named.size > 0) return { protocols: { x402, mpp: null }, fault: null, offers: false };
  if (['intent', 'method', 'amount'].some((key) => key in info)) return offerTerms([info], x402);
  return { protocols: { x402, mpp: 'incomplete' }, fault: NO_OFFERS, offers: false };
}

// ---- The operations of the document ----

const METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch']);
// beside the words for a cart: what an address that orders or pays holds, also
// run together, as in `createorder`. `pay` covers `payment`
const ORDERING = /checkout|cart|order|buy|pay|purchase|charge|subscribe/i;

/** Whether an address's path names a cart, a checkout, an order, a purchase or a payment. */
const orders = (path: string): boolean => path.split('/').some((segment) => isCartSegment(segment) || ORDERING.test(segment));

interface Found {
  operation: PaidOperation;
  method: string;
  path: string;
  item: Record<string, unknown>;
  body: Record<string, unknown>;
}

// those of the first operations of the document that are priced or declare a 402, and whether there are more
function paidOperations(document: Record<string, unknown>): { found: Found[]; more: boolean } {
  const found: Found[] = [];
  let read = 0;
  for (const [path, item] of Object.entries(document['paths'] as Record<string, unknown>)) {
    if (!path.startsWith('/') || !isObject(item)) continue;
    for (const [method, body] of Object.entries(item)) {
      if (!METHODS.has(method) || !isObject(body)) continue;
      if (read === MOST_OPERATIONS) return { found, more: true };
      read += 1;
      const info = body['x-payment-info'];
      const priced = isObject(info);
      const declares402 = isObject(body['responses']) && '402' in body['responses'];
      if (!priced && !declares402) continue;
      const terms: Terms = priced
        ? termsIn(info) : { protocols: { x402: false, mpp: null }, fault: null, offers: false };
      const name = cut(`${method.toUpperCase()} ${path}`);
      found.push({ operation: { name, priced, ...terms, declares402, answer: null }, method, path, item, body });
    }
  }
  return { found, more: false };
}

// whether a parameter must be given, or may have to
const required = (parameters: unknown): boolean => Array.isArray(parameters)
  && parameters.some((each) => isObject(each) && ('$ref' in each || each['required'] === true));

const firstServers = (...levels: Array<Record<string, unknown>>): unknown[] | undefined => levels
  .map((level) => level['servers'])
  .find((servers): servers is unknown[] => Array.isArray(servers) && servers.length > 0);

// a server's URL without a closing slash, and whether its path orders or pays
interface Base { url: string; path: string; orders: boolean }

// null when nothing under the server is asked
function baseOf(server: unknown, from: string, site: string): Base | null {
  const url = isObject(server) ? server['url'] : undefined;
  if (typeof url !== 'string' || url.includes('{')) return null;
  const base = URL.parse(url, from);
  if (base === null || !onSite(base, site)) return null;
  let end = base.pathname.length;
  while (base.pathname[end - 1] === '/') end -= 1;   // a pattern would take the square of their number
  const path = base.pathname.slice(0, end);
  const whole = base.origin + path;
  return whole.length > MOST_OF_BASE ? null : { url: whole, path, orders: orders(path) };
}

const trimmed = (path: string): string => (path.endsWith('/') ? path.slice(0, -1) : path);

function isUnder(url: URL, address: URL): boolean {
  const path = trimmed(address.pathname);
  return sameHostname(url.hostname, address.hostname) && url.port === address.port
    && (url.pathname === path || url.pathname.startsWith(`${path}/`));
}

interface Chosen { asked: Array<{ operation: PaidOperation; url: string }>; left: string | null }

// Up to the most operations that a plain GET may ask, those that are priced
// first, and why the first one that must not be asked for its address is left out.
function toAsk(found: Found[], document: Record<string, unknown>, from: string, site: string, apis: URL[]): Chosen {
  const chosen: Chosen = { asked: [], left: null };
  // one server can be long and belong to every operation: read once
  const bases = new Map<unknown, Base | null>();
  const ordered = [...found.filter(({ operation }) => operation.priced), ...found.filter(({ operation }) => !operation.priced)];
  for (const { operation, method, path, item, body } of ordered) {
    if (chosen.asked.length === MOST_ASKED) break;
    // never what needs a value to be asked
    if (method !== 'get' || path.includes('{') || required(item['parameters']) || required(body['parameters'])) continue;
    const server = firstServers(body, item, document)?.[0] ?? { url: '/' };
    let base = bases.get(server);
    if (base === undefined) {
      base = baseOf(server, from, site);
      bases.set(server, base);
    }
    const url = base === null ? null : URL.parse(base.url + path);
    if (base === null || url === null || !onSite(url, site)) continue;
    // the server's part was judged once; a path with `..` can leave it
    const own = url.pathname.startsWith(`${base.path}/`) ? url.pathname.slice(base.path.length) : null;
    const why = (own === null ? orders(url.pathname) : base.orders || orders(own))
      ? 'its address names a cart, an order or a payment'
      : apis.some((api) => isUnder(url, api)) ? 'it is under an API address of the ACP or UCP file' : null;
    if (why === null) chosen.asked.push({ operation, url: url.href });
    else chosen.left ??= `${operation.name} was not asked: ${why}`;
  }
  return chosen;
}

// ---- All of it ----

interface Asked { paywall: Paywall | null; status: number | null; failure: string | null }

// one GET; an answer from another site says nothing of this one
async function ask({ site, fetcher }: SiteContext, url: string): Promise<Asked> {
  try {
    const response = await fetcher.get(url);
    requireAnswer(response);
    return onSite(new URL(response.finalUrl), site)
      ? { paywall: paywallOf(response), status: response.status, failure: null }
      : { paywall: null, status: null, failure: null };
  } catch (error) {
    return { paywall: null, status: null, failure: reasonOf(error) };
  }
}

const isOpenApi = (json: Record<string, unknown>): boolean =>
  isObject(json['paths']) && (typeof json['openapi'] === 'string' || typeof json['swagger'] === 'string');

async function workOut(ctx: SiteContext): Promise<Charges> {
  // the page checks ask for the same addresses, so this adds no request in a run
  const pages = await Promise.all([...new Set([ctx.site, ...ctx.pages])].map((url) => ask(ctx, url)));
  const url = new URL('/openapi.json', ctx.site).href;
  let published: Published;
  let documentFailure: string | null = null;
  try {
    published = await publishedJson(ctx, '/openapi.json', isOpenApi);
  } catch (error) {
    documentFailure = reasonOf(error);
    published = { url, none: documentFailure, unsure: true };
  }
  const document = 'json' in published
    ? { url, none: null, unsure: false } : { url, none: published.none, unsure: published.unsure };
  const { found, more } = 'json' in published ? paidOperations(published.json) : { found: [], more: false };
  const chosen: Chosen = 'json' in published
    ? toAsk(found, published.json, published.response.finalUrl, ctx.site, await apiAddresses(ctx))
    : { asked: [], left: null };
  const answers = await Promise.all(chosen.asked.map((each) => ask(ctx, each.url)));
  answers.forEach(({ paywall, status }, index) => { chosen.asked[index]!.operation.answer = paywall ?? status; });

  const paywalls = new Map<string, Paywall>();
  for (const { paywall } of [...pages, ...answers]) if (paywall !== null) paywalls.set(paywall.url, paywall);
  // one page that cannot be read says little; all of them say that the site was not seen
  const pageFailure = pages.every(({ failure }) => failure !== null) ? pages[0]!.failure : null;
  const unreadRest = more ? `${url} has more than ${MOST_OPERATIONS} operations; the rest were not read` : null;
  return {
    paywalls: [...paywalls.values()],
    document,
    operations: found.map(({ operation }) => operation),
    unread: documentFailure ?? answers.find(({ failure }) => failure !== null)?.failure ?? pageFailure
      ?? unreadRest,
    leftOut: chosen.left,
  };
}

const charges = new WeakMap<SiteContext, Promise<Charges>>();

/** The verdict's reason when all that could decide it is an operation in `leftOut`. */
export const neverAsked = (leftOut: string): string =>
  `the paid operations are ones this scanner never asks (${leftOut})`;

/** Worked out once for a run. Never throws. */
export function readCharges(ctx: SiteContext): Promise<Charges> {
  let read = charges.get(ctx);
  if (read === undefined) {
    read = workOut(ctx);
    charges.set(ctx, read);
  }
  return read;
}
