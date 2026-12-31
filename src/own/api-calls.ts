// The few requests that the checks of the API send to it. Which operations
// are asked is decided here and nowhere else: the document that names them is
// the site's, and the API behind it is live.
import { isObject } from '../adapters/shared.ts';
import { apiSite, notRead, type ApiSite } from './api.ts';
import { cut, isHtml, MISSING_PATH, perRun, requireAnswer, typeOf, type Failed, type Finding, type SiteContext } from './check.ts';
import type { Fetched } from './fetcher.ts';
import { serverReader, type OpenApi, type Operation } from './openapi.ts';
import { refusalByName, refusalOf } from './refusal.ts';

const MOST_ASKED = 3;
const MOST_SERVERS = 100;
const LONGEST_SERVER = 2_000;
const LONGEST_TYPE = 100;
const PROBLEMS = 'application/problem+json, application/json';
const MEDIA_TYPE = /^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/;

// `stated`: the document names the server, as in `OpenApi`
export interface Called { operation: Operation; url: string; stated: boolean; response: Fetched }
export interface Choice {
  chosen: Array<Omit<Called, 'response'>>;
  left: Map<string, number>;             // how many operations are not asked, by reason
  held: string | null;                   // the first of those that their words or address hold back, and why
}

const HELD = 'held back by its address or name';

// one in the path always is, and what another file says is not known
const isRequired = ({ required, $ref, in: place }: Record<string, unknown>): boolean =>
  (required !== undefined && required !== false) || $ref !== undefined || place === 'path';

const isSuccess = ({ status }: { status: string }): boolean => /^(2|default$)/i.test(status);

// as `charges.ts` knows one, but whatever its terms are
const isPaid = ({ responses, 'x-payment-info': terms }: Record<string, unknown>): boolean =>
  (terms !== undefined && terms !== null) || (isObject(responses) && Object.hasOwn(responses, '402'));

// why an operation is not asked, going by all but its address
function barred({ method, path, value, parameters, responses, open, unread }: Operation): string | null {
  if (method !== 'get') return 'not GET';
  if (path.includes('{')) return 'with a path template';
  if (unread) return 'with parts that cannot be read';
  if (parameters.some(isRequired)) return 'with a required parameter';
  if (value['requestBody'] !== undefined) return 'with a request body';
  if (!open) return 'with a sign-in';
  // A server that takes an account's credit answers without a 402, and only the payment rules are for these.
  if (isPaid(value)) return 'described as paid';
  if (value['deprecated'] === true) return 'deprecated';
  return responses.some(isSuccess) ? null : 'without a documented success';
}

// the address of an operation, or why it is not asked
function addressOf(site: URL, path: string, servers: Array<string | null>): { url: URL } | { why: string } {
  const urls = servers.slice(0, MOST_SERVERS)
    .map((server) => (server === null || server.length > LONGEST_SERVER ? null : new URL(server)));
  // one server elsewhere is enough: the document does not say which one is meant for a stranger
  const elsewhere = urls.length === 0 || servers.length > MOST_SERVERS
    // the origin of a `blob:` URL is that of the URL within it
    || urls.some((url) => url === null || url.protocol !== site.protocol || url.origin !== site.origin || url.username !== '' || url.password !== '');
  if (elsewhere) return { why: 'not on the origin of the site alone' };
  const { href } = urls[0]!;
  let end = href.length;
  while (href[end - 1] === '/') end -= 1;
  return { url: new URL(href.slice(0, end) + path) };
}

// Says whether a document describes the GET at a path as paid, by the path as another document writes it or in full.
function paidReader(document: OpenApi | null): (written: string, full: string) => boolean {
  const written = new Set<string>();
  const full = new Set<string>();
  for (const { method, path, value } of document?.operations ?? []) {
    if (method !== 'get' || !isPaid(value)) continue;
    written.add(path);
    for (const server of document!.servers) full.add(new URL(server.replace(/\/+$/, '') + path).pathname);
  }
  return (path, pathname) => written.has(path) || full.has(pathname);
}

/**
 * The operations of the document that may be asked, at most 3 and the same on every run. `beside` is another
 * document of the site, which can describe one of them as paid. When that could not be read, none is asked.
 */
export function operationsToAsk(site: string, document: OpenApi, beside: ApiSite['beside'] = null): Choice {
  const chosen: Choice['chosen'] = [];
  const left: Choice['left'] = new Map();
  const origin = new URL(site);
  const serversOf = serverReader(document);
  const doubt = beside !== null && 'unread' in beside ? `perhaps paid, as ${cut(beside.unread)}` : null;
  const isPaidBeside = paidReader(beside !== null && 'unread' in beside ? null : beside);
  let held: Choice['held'] = null;
  for (const operation of document.operations) {
    let why = barred(operation);
    if (why === null) {
      const { servers, stated } = serversOf(operation);
      const address = addressOf(origin, operation.path, servers);
      const refusal = 'why' in address ? null : refusalByName(operation.value) ?? refusalOf(address.url);
      if ('why' in address) why = address.why;
      else if (isPaidBeside(operation.path, address.url.pathname)) why = 'described as paid';
      else if (doubt !== null) why = doubt;
      else if (refusal !== null) {
        why = HELD;
        held ??= `GET ${cut(operation.path)}: ${refusal}`;
      } else if (chosen.length === MOST_ASKED) why = `beyond the first ${MOST_ASKED}`;
      else chosen.push({ operation, url: address.url.href, stated });
    }
    if (why !== null) left.set(why, (left.get(why) ?? 0) + 1);
  }
  return { chosen, left, held };
}

/** The media types that the document names for a response, in lower case and without parameters. */
export function typesOf({ root }: OpenApi, operation: Operation, response: Record<string, unknown>): string[] {
  const produces = operation.value['produces'] ?? root['produces'];
  const listed: unknown[] = root['swagger'] !== undefined ? (Array.isArray(produces) ? produces : [])
    : isObject(response['content']) ? Object.keys(response['content']) : [];
  return listed.filter((type) => typeof type === 'string').map((type) => type.split(';')[0]!.trim().toLowerCase())
    .filter((type) => type !== '');
}

function acceptOf(document: OpenApi, operation: Operation): string {
  const success = operation.responses.find(isSuccess)!;       // no operation is asked without one
  return typesOf(document, operation, success.value).find((type) => type.length <= LONGEST_TYPE && MEDIA_TYPE.test(type)) ?? 'application/json';
}

/** True for an answer that sends the caller elsewhere. It is not followed, and says nothing of the operation. */
export const isRedirect = ({ status }: Fetched): boolean => status >= 300 && status < 400;

/** What the operations answered. `redirected` are the addresses that sent the scanner elsewhere. */
export const callApi = perRun(async (ctx): Promise<{ called: Called[]; redirected: string[]; failed: Failed }> => {
  const { document, beside } = await apiSite(ctx);
  const called: Called[] = [];
  const redirected: string[] = [];
  let failed: Failed = null;
  for (const { operation, url, stated } of document === null ? [] : operationsToAsk(ctx.site, document, beside).chosen) {
    try {
      const response = await ctx.fetcher.get(url, { accept: acceptOf(document!, operation), body: false, redirects: false });
      requireAnswer(response);
      if (isRedirect(response)) redirected.push(url);
      else called.push({ operation, url, stated, response });
    } catch (error) {
      failed ??= { error };
    }
  }
  return { called, redirected, failed };
});

const HTML = /^(text\/html|application\/xhtml\+xml)$/;

/** True for a web page, which is not an answer of the API: a site can give one for every address. */
export const isWebPage = (response: Fetched): boolean => HTML.test(typeOf(response)) || isHtml(response);

/**
 * The answer for an address of the API that does not exist, or null when there is none that may be
 * asked. `apart`: the site states an address for the API that is not that of its pages.
 */
export const missingCall = perRun(async (ctx): Promise<{ apart: boolean; response: Fetched } | null> => {
  const { origin } = new URL(ctx.site);
  const bases = (await apiSite(ctx)).bases
    .filter(({ url }) => new URL(url).origin === origin && refusalOf(new URL(url + MISSING_PATH)) === null);
  const base = bases.find(({ apart }) => apart) ?? bases[0];
  if (base === undefined) return null;
  const response = await ctx.fetcher.get(base.url + MISSING_PATH, {
    accept: PROBLEMS, redirects: false,
  });
  requireAnswer(response);
  return { apart: base.apart && base.stated, response };
});

/**
 * The answer to one more GET, with an `Origin` header: of the first operation that answered with
 * success, else of the address that does not exist. Null when there is nothing that may be asked,
 * and 'web page' when only pages answered.
 */
export async function crossOriginCall(ctx: SiteContext, origin: string): Promise<Fetched | 'web page' | null> {
  const { document } = await apiSite(ctx);
  const worked = (await callApi(ctx)).called.find(({ response }) => response.status < 300 && !isWebPage(response));
  const missing = worked === undefined ? (await missingCall(ctx))?.response : undefined;
  if (missing !== undefined && !isRedirect(missing) && isWebPage(missing)) return 'web page';
  const url = worked?.url ?? missing?.url;
  if (url === undefined) return null;
  const accept = worked === undefined ? PROBLEMS : acceptOf(document!, worked.operation);
  const response = await ctx.fetcher.get(url, { accept, origin, body: false, redirects: false });
  requireAnswer(response);
  return response;
}

const skip = (message: string): Finding => ({ status: 'skip', message });

/** The verdict on an answer that sent the scanner elsewhere. */
export const redirectSkip = (url: string): Finding => skip(`${cut(url)} answered with a redirect, which is not followed`);

/** The verdict when the addresses that were asked gave web pages. */
export const pageSkip = (): Finding => skip('every address of the API that was asked answered with a web page, so no answer of the API was seen');

/** The verdict when no operation may be asked. Throws a `NotReadError` when the site could not be read for a description. */
export async function noOperation(ctx: SiteContext): Promise<Finding> {
  const { document, beside, other, failed } = await apiSite(ctx);
  if (document === null) {
    if (failed !== null) throw notRead(failed);
    return skip(other === null ? 'no description of an API' : `no description of an API was read: ${cut(other)}`);
  }
  const { left, held } = operationsToAsk(ctx.site, document, beside);
  const why = left.size === 0 ? 'it has no operation' : [...left].map(([reason, count]) => `${count} ${reason}`).join(', ');
  return skip(`${cut(document.url)} names nothing that is safe to ask: ${why}${held === null ? '' : ` (${held})`}`);
}

/** The verdict when no address of the API may be asked, not even one that does not exist. Throws as `noOperation` does. */
export async function noAddress(ctx: SiteContext): Promise<Finding> {
  const { document, bases: [base] } = await apiSite(ctx);
  if (base === undefined && document === null) return noOperation(ctx);
  const why = base === undefined ? `${cut(document!.url)} names none that is public`
    : new URL(base.url).origin === new URL(ctx.site).origin
      ? `of ${cut(base.url)}, ${refusalOf(new URL(base.url))!}` : `${cut(base.url)} is on another origin`;
  return skip(`no address of the API may be asked: ${why}`);
}
