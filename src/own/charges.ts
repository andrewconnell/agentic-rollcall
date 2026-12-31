// What a site asks to be paid for: the answers 402 of its pages and operations,
// and the payment terms in its `/openapi.json`. Every request is a GET without a
// payment, which costs nothing: a server that charges answers 402. The site's
// document chooses the operations, so one is asked only on the scanned origin and
// without following a redirect; `refusal.ts` holds back those that sound like a change. One
// that needs a sign-in is not asked. The reader of the OpenAPI document is small on purpose. `openapi.ts`
// has the other one, for the rules of the API: it reads fewer operations, and wants every server of one on the site.
import { isObject } from '../adapters/shared.ts';
import { cut, readJson, reasonOf, requireAnswer, type SiteContext } from './check.ts';
import { sameHostname } from './access.ts';
import { apiAddresses, onSite, publishedJson, type Published } from './commerce.ts';
import type { Fetched } from './fetcher.ts';
import { NotReadError } from './files.ts';
import { schemesOf } from './oauth.ts';
import { isOpen, once, securityOf } from './openapi.ts';
import { plainPath, refusalByName, refusalOf } from './refusal.ts';

export interface Paywall { url: string; x402: 'terms' | 'incomplete' | null; mpp: boolean }   // one answer 402
export interface PaidOperation {
  name: string;                                          // `GET /reports`
  priced: boolean;                                       // has an `x-payment-info` object
  protocols: { x402: boolean; mpp: 'complete' | 'incomplete' | null };
  fault: string | null;                                  // what an incomplete MPP offer lacks
  offers: boolean;                                       // names MPP or holds offers, however short
  declares402: boolean;                                  // `responses` has a `402`
  answer: Paywall | number | null;                       // to a GET; the status when not 402; null when not asked or not answered
  leftOut: string | null;                                // why a GET that could be sent was not, or gave a redirect
}
export interface Charges {
  paywalls: Paywall[];                                   // of pages and of operations
  document: { url: string; none: string | null; unsure: boolean };   // /openapi.json, as in Published
  operations: PaidOperation[];                           // those that are priced or declare a 402
  unread: string | null;                                 // the first reason why something was not read
  leftOut: string | null;                                // the first `leftOut` with its name, but for the limit
}

/** The most operations that are asked. */
export const MOST_ASKED = 5;
const PAST_LIMIT = `was not asked: the limit of ${MOST_ASKED} was reached`;
const MOST_OPERATIONS = 10_000;     // of a document, that are read
const MOST_OF_BASE = 500;           // characters of a server's URL, which every operation under it repeats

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
  // an amount alone can be the price of another protocol
  if (['intent', 'method'].some((key) => key in info)) return offerTerms([info], x402);
  return { protocols: { x402, mpp: 'incomplete' }, fault: NO_OFFERS, offers: false };
}

// ---- The operations of the document ----

const METHODS = new Set(['get', 'put', 'post', 'delete', 'options', 'head', 'patch']);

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
      found.push({ operation: { name, priced, ...terms, declares402, answer: null, leftOut: null }, method, path, item, body });
    }
  }
  return { found, more: false };
}

// whether a parameter must be given, or may have to: what cannot be read may say so
const required = (parameters: unknown): boolean => parameters !== undefined && (!Array.isArray(parameters)
  || parameters.some((each) => !isObject(each) || '$ref' in each || each['required'] === true || each['in'] === 'path'));

const firstServers = (...levels: Array<Record<string, unknown>>): unknown[] | undefined => levels
  .map((level) => level['servers'])
  .find((servers): servers is unknown[] => Array.isArray(servers) && servers.length > 0);

// the URL of the server of an operation, as the document writes it
function serverOf({ item, body }: Found, document: Record<string, unknown>, from: string): unknown {
  if (typeof document['openapi'] === 'string') {
    const server = firstServers(body, item, document)?.[0] ?? { url: '/' };
    return isObject(server) ? server['url'] : undefined;
  }
  // Swagger 2 writes it in parts
  const at = new URL(from);
  const { host = at.host, basePath = '/' } = document;
  if (typeof host !== 'string' || typeof basePath !== 'string') return undefined;
  const own = at.protocol.slice(0, -1);
  const schemes = [body['schemes'], document['schemes']].find((each): each is unknown[] => Array.isArray(each) && each.length > 0) ?? [own];
  const scheme = schemes.includes(own) ? own : ['http', 'https'].find((each) => schemes.includes(each));
  return scheme === undefined ? undefined : `${scheme}://${host}${basePath}`;   // a list may hold anything
}

type Address = { url: URL } | { refused: string };

// the address of an operation under its server, or why it is not asked
function addressOf(server: unknown, path: string, from: string, origin: string): Address {
  if (typeof server === 'string' && server.length > MOST_OF_BASE) return { refused: 'the address of its server is too long' };
  const base = typeof server === 'string' && !server.includes('{') ? URL.parse(server, from) : null;
  if (base === null) return { refused: 'the address of its server cannot be read' };
  // Another port or a subdomain can be a service that is not meant to be asked. The origin of a `blob:` URL is
  // that of the URL within it
  if (!['http:', 'https:'].includes(base.protocol) || base.origin !== origin) return { refused: `its server is not on ${origin}` };
  if (/[?#]/.test(base.href)) return { refused: 'the address of its server holds a query or a fragment' };
  // resolved as a whole, as a path with `..` can leave its server, and one with `//` the site
  const url = URL.parse(base.pathname.replace(/\/+$/, '') + path, origin);
  if (url === null) return { refused: 'its address cannot be read' };
  return url.origin === origin ? { url } : { refused: `its address is not on ${origin}` };
}

// The paths of the ACP and UCP files' API addresses at the scanned address, or null as for `apiAddresses`. Like
// those they are held against, as `refusalOf` reads a path: no way of writing one hides that it is under another.
async function apiPaths(ctx: SiteContext): Promise<string[] | null> {
  const site = new URL(ctx.site);
  const addresses = await apiAddresses(ctx);
  return addresses && addresses.filter((api) => sameHostname(site.hostname, api.hostname) && site.port === api.port)
    .map((api) => plainPath(api.pathname)).filter((path) => path !== null);
}

// The security schemes by which the protocols are paid: the HTTP scheme of MPP, and the headers of x402, version 1 and 2.
// Only what such a scheme does counts, as any key can be named after a protocol.
const PAYMENT_HEADERS = new Set(['x-payment', 'payment-signature']);
const isPayment = ({ type, scheme, in: place, name }: Record<string, unknown>): boolean => (type === 'http'
  ? typeof scheme === 'string' && scheme.toLowerCase() === 'payment'
  : type === 'apiKey' && place === 'header' && typeof name === 'string' && PAYMENT_HEADERS.has(name.toLowerCase()));

// Says whether an operation needs a sign-in, as the rules of the API read it, but that a payment is none.
function signInReader(root: Record<string, unknown>): (body: Record<string, unknown>) => boolean {
  const payments = new Set(schemesOf({ root }).filter(({ value }) => isPayment(value)).map(({ name }) => name));
  const withoutPayments = (need: unknown): unknown =>
    (isObject(need) ? Object.fromEntries(Object.entries(need).filter(([name]) => !payments.has(name))) : need);
  const open = once((security) => isOpen(Array.isArray(security) ? security.map(withoutPayments) : security));
  return (body) => !open(securityOf(root, body));
}

interface Asking { operation: PaidOperation; url: string }

// Up to the most operations that a plain GET may ask, those that are priced
// first. Every other one that a GET could ask says why it is not.
async function toAsk(found: Found[], document: Record<string, unknown>, from: string, ctx: SiteContext): Promise<Asking[]> {
  const { origin } = new URL(ctx.site);
  const asked: Asking[] = [];
  const needsSignIn = signInReader(document);
  let apis: string[] | null | undefined;
  const refusalAt = async (url: URL): Promise<string | null> => {
    const refused = refusalOf(url);
    if (refused !== null) return refused;
    if (apis === undefined) apis = await apiPaths(ctx);   // only once an operation can be asked
    if (apis === null) return 'the ACP or UCP file, which may name it as an API address, could not be read in full';
    const path = `${plainPath(url.pathname)}/`;
    return apis.some((api) => path.startsWith(`${api}/`)) ? 'it is under an API address of the ACP or UCP file' : null;
  };
  const ordered = [...found.filter(({ operation }) => operation.priced), ...found.filter(({ operation }) => !operation.priced)];
  for (const each of ordered) {
    const { operation, method, path, item, body } = each;
    // never what needs a value to be asked, or may, by an item that is not read
    if (method !== 'get' || '$ref' in item || path.includes('{') || required(item['parameters']) || required(body['parameters'])) continue;
    if (asked.length === MOST_ASKED) {
      operation.leftOut = PAST_LIMIT;
      continue;
    }
    if (needsSignIn(body)) {
      operation.leftOut = 'was not asked: it needs a sign-in';
      continue;
    }
    const address = addressOf(serverOf(each, document, from), path, from, origin);
    if ('refused' in address) {
      operation.leftOut = `was not asked: ${address.refused}`;
      continue;
    }
    const refused = refusalByName(body) ?? await refusalAt(address.url);
    if (refused === null) asked.push({ operation, url: address.url.href });
    else operation.leftOut = `was not asked: ${refused}`;
  }
  return asked;
}

// ---- All of it ----

interface Asked { paywall: Paywall | null; status: number | null; failure: string | null }

// one GET of a page of the run; an answer from another site says nothing of this one
async function askPage({ site, fetcher }: SiteContext, url: string): Promise<Asked> {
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

// one GET of an operation, and no other: a redirect can lead to any address
async function askOperation({ fetcher }: SiteContext, { operation, url }: Asking): Promise<Asked> {
  try {
    const response = await fetcher.get(url, { redirects: false });
    requireAnswer(response);
    const { status } = response;
    if (status >= 300 && status < 400) {
      operation.leftOut = 'was not judged: the operation redirects, and a redirect is not followed';
      return { paywall: null, status: null, failure: null };
    }
    return { paywall: paywallOf(response), status, failure: null };
  } catch (error) {
    return { paywall: null, status: null, failure: reasonOf(error) };
  }
}

const isOpenApi = (json: Record<string, unknown>): boolean =>
  isObject(json['paths']) && (typeof json['openapi'] === 'string' || typeof json['swagger'] === 'string');

async function workOut(ctx: SiteContext): Promise<Charges> {
  // the page checks ask for the same addresses, so this adds no request in a run
  const pages = await Promise.all([...new Set([ctx.site, ...ctx.pages])].map((url) => askPage(ctx, url)));
  const url = new URL('/openapi.json', ctx.site).href;
  let published: Published;
  let documentFailure: string | null = null;
  try {
    published = await publishedJson(ctx, '/openapi.json', isOpenApi);
  } catch (error) {
    const none = reasonOf(error);
    // a file that was not asked may be there, and no other try would read it
    if (!(error instanceof NotReadError)) documentFailure = none;
    published = { url, none, unsure: true, broken: false };
  }
  const document = 'json' in published
    ? { url, none: null, unsure: false } : { url, none: published.none, unsure: published.unsure };
  const { found, more } = 'json' in published ? paidOperations(published.json) : { found: [], more: false };
  const asking = 'json' in published
    ? await toAsk(found, published.json, published.response.finalUrl, ctx) : [];
  const answers = await Promise.all(asking.map((each) => askOperation(ctx, each)));
  answers.forEach(({ paywall, status }, index) => { asking[index]!.operation.answer = paywall ?? status; });
  // past the limit, those that were asked decide
  const left = found.find(({ operation }) => operation.leftOut !== null && operation.leftOut !== PAST_LIMIT)?.operation;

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
    leftOut: left === undefined ? null : `${left.name} ${left.leftOut}`,
  };
}

const charges = new WeakMap<SiteContext, Promise<Charges>>();

/** The verdict's reason when all that could decide it is an operation in `leftOut`. */
export const unjudged = (leftOut: string): string => `no paid operation could be judged (${leftOut})`;

/** Worked out once for a run. Never throws. */
export function readCharges(ctx: SiteContext): Promise<Charges> {
  let read = charges.get(ctx);
  if (read === undefined) {
    read = workOut(ctx);
    charges.set(ctx, read);
  }
  return read;
}
