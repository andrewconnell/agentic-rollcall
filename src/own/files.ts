// The one way to read an address that is neither a page of the run nor an
// operation of the API: a well-known file, a file or a page that the site
// names, or a usual address that the scanner tries. Each address is judged
// before it is asked, and so is each that a redirect leads to. Two kinds of
// request have a stricter rule of their own: `mcp.ts` for the endpoint of a
// server, and `oauth.ts`, which gives its rule to `readHops`.
import { cut, reasonOf, requireAnswer, type Finding, type SiteContext } from './check.ts';
import { registrable } from './docs-address.ts';
import { NotAskedError, type Fetched, type Fetcher, type FetchVariant } from './fetcher.ts';
import { mayAsk } from './local.ts';
import { refusalOfFile, refusalOfPage } from './refusal.ts';

const HOPS = 5;            // redirects followed

/** A file or page that was not read, because its address or that of a redirect was not asked. It may be there. */
export class NotReadError extends Error {}

interface Asker { site: string; fetcher: Pick<Fetcher, 'get'> }
type Variant = Pick<FetchVariant, 'accept' | 'body'>;

/** Where the reading of an address stopped: at the answer that sent it to `next`, or before it began. */
export interface Stop { why: string; at: URL; next: { location: string; url: URL | null } | null }

/**
 * The answer at `start`, after at most 5 redirects. `refusal` says of each address in turn why it is
 * not asked, or null.
 */
export async function readHops(
  ctx: Asker, start: URL, variant: Variant, refusal: (url: URL, hop: number) => string | null,
): Promise<Fetched | Stop> {
  const redirects: Fetched['redirects'] = [];
  let at = start;
  let next: Stop['next'] = null;
  for (let hop = 0; ; hop += 1) {
    const url = next === null ? start : next.url;
    const why = url === null ? 'it is not a public http(s) address' : hop > HOPS ? `there are more than ${HOPS} redirects` : refusal(url, hop);
    if (why !== null) return { why, at, next };
    let response: Fetched;
    try {
      response = await ctx.fetcher.get(url!.href, { ...variant, redirects: false });
    } catch (error) {
      if (error instanceof NotAskedError) return { why: error.message, at, next };
      throw error;
    }
    const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (location === null) return hop === 0 ? response : { ...response, url: start.href, redirects };
    at = url!;
    next = { location, url: mayAsk(ctx, URL.parse(location, at) ?? '') };
    redirects.push({ from: at.href, to: next.url?.href ?? location, status: response.status });
  }
}

export interface Address extends Variant {
  // No file of the site names it: the scanner tries it. Many sites send every address that they do
  // not have to a sign-in elsewhere, so a redirect to another site is not followed.
  guessed?: true | undefined;
  page?: true;             // a web page, which a visitor can open, and not a file
  known?: RegExp;          // file names of the kind that is wanted, which are read whatever folder they are in
  trusted?: string;        // a host with its port that the caller named, and that may be private
}

function judge(start: URL, { guessed, page, known }: Address): (url: URL, hop: number) => string | null {
  const { pathname, search } = start;
  const name = pathname.slice(pathname.lastIndexOf('/') + 1);
  // the name of a usual file is known; another word, as in `/ask`, is no name of a file
  const isKnown = (each: string): boolean =>
    (guessed === true && pathname.includes('.') && each === name) || known?.test(each) === true;
  return (url, hop) => {
    if (guessed) {
      if (hop === 0) return null;        // the words are the scanner's own
      if (registrable(url.hostname) !== registrable(start.hostname)) return 'it is on another site';
      if (url.search === search) url = new URL(url.origin + url.pathname);
    }
    return page ? refusalOfPage(url) : refusalOfFile(url, isKnown);
  };
}

/** The answer at an address, whatever its status. Throws a `NotReadError` when it, or where it leads, is not asked. */
export async function readAddress(ctx: Asker, address: string, how: Address = {}): Promise<Fetched> {
  const url = URL.parse(address, ctx.site);
  const start = url !== null && url.host === how.trusted ? url : mayAsk(ctx, url ?? '');
  const { accept, body } = how;
  const at = cut(url?.href ?? address);
  if (start === null) throw new NotReadError(`${at} was not asked: it is not a public http(s) address`);
  const read = await readHops(ctx, start, { accept, body }, judge(start, how));
  if (!('why' in read)) return read;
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

// a static file, whatever folder it is in
const SITEMAP = /sitemap|\.xml$/i;

/** A sitemap that robots.txt or another sitemap names. Throws as `readWhole` does. */
export const readSitemap = (ctx: Asker, url: string, trusted?: string): Promise<Fetched> =>
  readWhole(ctx, url, { known: SITEMAP, trusted });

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
