// The one way to read an address that is neither a page of the run nor an
// operation of the API: a well-known file, a file or a page that the site
// names, or a usual address that the scanner tries. Each address is judged
// before it is asked, and so is each that a redirect leads to. Three kinds
// of request have a stricter rule of their own: `mcp.ts` for the endpoint of a
// server, and `oauth.ts` and `ai-crawler-response-time.ts`, which give theirs
// to `readHops`.
import { sameHostname, samePage } from './access.ts';
import { cut, MISSING_PATH, NotReadError, reasonOf, requireAnswer, type Finding, type SiteContext } from './check.ts';
import { registrable } from './docs-address.ts';
import { NotAskedError, type Fetched, type Fetcher, type FetchVariant } from './fetcher.ts';
import { mayAsk } from './local.ts';
import { isSignIn, refusalOfFile, refusalOfHop, refusalOfLink, startsSignIn } from './refusal.ts';

export { NotReadError };

const HOPS = 5;            // redirects followed

interface Asker { site: string; fetcher: Pick<Fetcher, 'get'> }
type Variant = Pick<FetchVariant, 'accept' | 'body'>;

/** Where the reading of an address stopped: at the answer that sent it to `next`, or before it began. */
export interface Stop {
  why: string;
  at: URL;
  next: { location: string; url: URL | null } | null;
  last: Fetched | null;    // the answer at `at`, with the redirects before it
}

/**
 * The answer at `start`, after at most 5 redirects. `refusal` says of each address in turn why it is
 * not asked, or null.
 */
export async function readHops(
  ctx: Asker, start: URL, variant: Omit<FetchVariant, 'redirects'>, refusal: (url: URL, hop: number) => string | null,
): Promise<Fetched | Stop> {
  const redirects: Fetched['redirects'] = [];
  let at = start;
  let next: Stop['next'] = null;
  let last: Stop['last'] = null;
  for (let hop = 0; ; hop += 1) {
    const url = next === null ? start : next.url;
    const why = url === null ? 'it is not a public http(s) address' : hop > HOPS ? `there are more than ${HOPS} redirects` : refusal(url, hop);
    if (why !== null) return { why, at, next, last };
    let response: Fetched;
    try {
      response = await ctx.fetcher.get(url!.href, { ...variant, redirects: false });
    } catch (error) {
      if (error instanceof NotAskedError) return { why: error.message, at, next, last };
      throw error;
    }
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (location === null) return hop === 0 ? response : { ...response, url: start.href, redirects };
    at = url!;
    last = { ...response, url: start.href, redirects: [...redirects] };
    next = { location, url: mayAsk(ctx, URL.parse(location, at) ?? '') };
    redirects.push({ from: at.href, to: next.url?.href ?? location, status: response.status });
  }
}

export interface Address extends Variant {
  // No file of the site names it: the scanner tries it. Many sites send every address that they do
  // not have to a sign-in elsewhere, so a redirect to another site is not followed.
  guessed?: true | undefined;
  page?: true;             // a web page, which a visitor can open, and not a file
  known?: RegExp;          // whole file names of the kind that is wanted, whose own words do not count
  plain?: boolean;         // the words of the first address do not count, only those of a redirect
  trusted?: string;        // a host with its port that the caller named, and that may be private
}

function judge(start: URL, { guessed, page, known, plain }: Address): (url: URL, hop: number) => string | null {
  const { pathname, search } = start;
  const name = pathname.slice(pathname.lastIndexOf('/') + 1);
  // the name of a usual file is known; another word, as in `/ask`, is no name of a file
  const isKnown = (each: string): boolean =>
    (guessed === true && pathname.includes('.') && each === name) || known?.test(each) === true;
  let before = start;
  return (url, hop) => {
    const from = before;
    before = url;
    if (guessed) {
      if (hop === 0) return null;        // the words are the scanner's own
      if (registrable(url.hostname) !== registrable(start.hostname)) return 'it is on another site';
      if (url.search === search) url = new URL(url.origin + url.pathname);
    }
    if (hop === 0 && plain) return null;
    if (hop > 0 && startsSignIn(url)) return 'it is a sign-in';
    if (!page) return refusalOfFile(url, isKnown);
    if (hop === 0) return refusalOfLink(url);
    return samePage(from, url) ? null : refusalOfHop(url)?.why ?? null;
  };
}

const placeOf = (location: string, base: URL): string | null => {
  const url = URL.parse(location, base);
  return url === null ? null : url.host + url.pathname;
};

// Whether the address, which the scanner guesses, is sent on because nothing is there. Many sites send
// a visitor to a sign-in from every address that they do not have, or to another one place.
async function isAbsent(ctx: Asker, start: URL, { next, last }: Stop): Promise<boolean> {
  if (next?.url && isSignIn(next.url)) return true;
  const first = last?.redirects[0]?.to ?? next!.location;       // a guess itself is always asked
  try {
    const { headers } = await ctx.fetcher.get(new URL(MISSING_PATH, start).href, { redirects: false });
    const usual = placeOf(headers.get('location') ?? '', start);
    return headers.has('location') && usual !== null && usual === placeOf(first, start);
  } catch {
    return false;
  }
}

/**
 * The answer at an address, whatever its status. Throws a `NotReadError` when it, or where it
 * leads, is not asked. A guess that is sent on like an address that does not exist gives the redirect: it is absent.
 */
export async function readAddress(ctx: Asker, address: string, how: Address = {}): Promise<Fetched> {
  const url = URL.parse(address, ctx.site);
  const start = url !== null && url.host === how.trusted ? url : mayAsk(ctx, url ?? '');
  const { accept, body } = how;
  const at = cut(url?.href ?? address);
  if (start === null) throw new NotReadError(`${at} was not asked: it is not a public http(s) address`);
  const read = await readHops(ctx, start, { accept, body }, judge(start, how));
  if (!('why' in read)) return read;
  if (how.guessed && read.last !== null && await isAbsent(ctx, start, read)) return read.last;
  throw new NotReadError(read.next === null ? `${at} was not asked: ${read.why}`
    : `${at} redirects to ${cut(read.next.url?.href ?? read.next.location)}, which was not followed: ${read.why}`);
}

/** As `readAddress`. Throws also when the server gave no answer to judge, or too large a file to read whole. */
export async function readWhole(ctx: Asker, address: string, how?: Address): Promise<Fetched> {
  const response = await readAddress(ctx, address, how);
  requireAnswer(response);
  if (response.status === 200 && response.truncated) throw new Error(`${response.url} is larger than 5 MB`);
  return response;
}

/** A file at a usual address, such as a well-known one, that nothing need name. Throws as `readWhole` does. */
export const readFile = (ctx: Asker, path: string, accept?: string): Promise<Fetched> =>
  readWhole(ctx, path, { guessed: true, accept });

// the usual names of a sitemap: a content system adds the kind of its pages, which can be any word
const SITEMAP = /^(?:[\w-]+[-_])?sitemap[\w-]*\.(?:xml(?:\.gz)?|txt)$/i;

// A file of the site that is a sitemap by its ending. Its folder and name can hold any word, as in
// `/sitemaps/orders.xml`. With a parameter or an encoded sign in it, the name can be that of something else.
function isOwnSitemap(site: string, address: string): boolean {
  const [url, own] = [URL.parse(address), new URL(site)];
  return url !== null && url.search === '' && sameHostname(url.hostname, own.hostname) && url.port === own.port
    && /\/[^/;%\\]+\.(?:xml(?:\.gz)?|txt)$/i.test(url.pathname);
}

/** A sitemap that robots.txt or another sitemap names. Throws as `readWhole` does. */
export const readSitemap = (ctx: Asker, url: string, trusted?: string): Promise<Fetched> =>
  readWhole(ctx, url, { known: SITEMAP, plain: isOwnSitemap(ctx.site, url), trusted });

/**
 * How many addresses gave nothing to judge, for the end of a message, with the reason of the first
 * that was not asked. '' for none.
 */
export function unreadWords(unread: unknown[]): string {
  const held = unread.filter((error) => error instanceof NotReadError);
  const failed = unread.length - held.length;
  return (held.length > 0 ? `; ${held.length} not judged: ${held[0]!.message}` : '') + (failed > 0 ? `; ${failed} could not be read` : '');
}

// what was not read can be the cause of another error
const isNotRead = (error: unknown): boolean =>
  error instanceof NotReadError || (error instanceof Error && isNotRead(error.cause));

/** Runs a check. One that stops because the scanner did not ask for a file cannot judge, so it is skipped. */
export async function findingFrom(work: () => Promise<Finding>): Promise<Finding> {
  try {
    return await work();
  } catch (error) {
    if (isNotRead(error)) return { status: 'skip', message: reasonOf(error) };
    throw error;
  }
}
