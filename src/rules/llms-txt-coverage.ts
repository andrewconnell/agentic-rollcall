// Pages are compared by a key, so that the address of a page in the sitemap
// and that of its markdown file, translation or other version in llms.txt are
// one page. Where the site may list its pages in another way, it is not failed:
// llms.txt is often a choice of pages, so only what is documentation beyond
// doubt can fail a site.
import { sameHostname } from '../own/access.ts';
import { cut, notTextFile, requireAnswer, type Check, type SiteContext } from '../own/check.ts';
import { readAddress, readFile, readSitemap } from '../own/files.ts';
import { docsStrength, isLanguage, wordStrength } from '../own/docs-address.ts';
import { evenly, webAddresses } from '../own/links.ts';
import { linksOf, readMarkdown } from '../own/markdown.ts';
import { EmptySitemap, sitemapPages, webUrl } from '../own/pages.ts';
import { listsUrls, namedByRobots } from '../own/sitemaps.ts';
import { readLlmsTxt } from './llms-txt.ts';

const FILES = 20;
const COMPARED = 50_000;
const SECTION_DEPTH = 10;
const ENOUGH_DOCS = 10;      // documentation pages that are judged alone, and missing pages that can fail a site

const LLMS_NAME = /^llms(-[^/]*)?\.txt$/i;
const LLMS_FILE = /\/llms(-[^/]*)?\.txt$/i;
const EXTENSION = /(\.html\.md|\.mdx?|\.html?|\.txt)$/;
const VERSION = /^(v?\d+(\.(\d+|x))*|latest|stable|next|current)$/;
const NOT_DOCS = new Set([
  'blog', 'news', 'press', 'about', 'about-us', 'company', 'team', 'careers', 'jobs', 'contact', 'pricing', 'legal',
  'privacy', 'terms', 'cookies', 'login', 'signin', 'sign-in', 'signup', 'sign-up', 'register', 'account', 'cart',
  'checkout', 'search', 'tag', 'tags', 'category', 'categories', 'author', 'authors', 'archive', 'page', 'changelog',
  'release-notes', 'releases', '404', '500', 'post', 'posts', 'article', 'articles',
]);
const YEAR = /^(19|20)\d\d$/;
const MONTH = /^(0[1-9]|1[0-2])$/;

function decoded(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

// the path's segments in lower case, without the file's extension and `index`
function segmentsOf({ pathname }: URL): string[] {
  const segments = decoded(pathname).toLowerCase().split('/').filter((segment) => segment !== '');
  const last = segments.pop()?.replace(EXTENSION, '');
  if (last !== undefined && last !== '' && last !== 'index') segments.push(last);
  return segments;
}

// where a site puts the language: near the start, or right after the part that names the documentation
const LANGUAGE_DEPTH = 3;
const inLanguagePlace = (segments: string[], index: number): boolean =>
  index < LANGUAGE_DEPTH || wordStrength(segments[index - 1]!) !== null;

// without the language and the version, which leaves '' for the home page
const keyOf = (segments: string[]): string => segments
  .filter((segment, index) => !(isLanguage(segment) && inLanguagePlace(segments, index)) && !VERSION.test(segment))
  .join('/');

const isDated = (segments: string[]): boolean =>
  segments.some((segment, index) => YEAR.test(segment) && MONTH.test(segments[index + 1] ?? ''));

const onSite = (ctx: SiteContext, url: URL): boolean => sameHostname(url.hostname, new URL(ctx.site).hostname);

interface SitePages {
  pages: Map<string, string>;    // by key
  docs: Set<string>;             // the keys of those that are likely documentation by address
  sure: Set<string>;             // of `docs`, those that are so beyond doubt
  listed: number;                // the sitemaps' addresses
}

// the site's pages that llms.txt could be expected to list, or null without a sitemap
async function sitePages(ctx: SiteContext): Promise<SitePages | null> {
  const named = await namedByRobots(ctx);
  const sitemaps: string[] = [];
  for (const url of named.length === 0 ? [new URL('/sitemap.xml', ctx.site).href] : named) {
    if (/\.gz$/i.test(new URL(url).pathname)) throw new Error(`the sitemap ${url} is gzipped, which is not supported`);
    const response = await (named.length === 0 ? readFile : readSitemap)(ctx, url);
    if (response.status === 200 && listsUrls(response.body)) sitemaps.push(url);
  }
  if (sitemaps.length === 0) return null;
  const listed = await sitemapPages(sitemaps, { get: (url) => readSitemap(ctx, url) });
  const pages = new Map<string, string>();
  const docs = new Set<string>();
  const sure = new Set<string>();
  for (const location of evenly(listed, COMPARED)) {
    const url = webUrl(location);
    if (url === null || !onSite(ctx, url)) continue;
    const segments = segmentsOf(url);
    const key = keyOf(segments);
    if (key === '' || isDated(segments) || segments.some((segment) => NOT_DOCS.has(segment))) continue;
    if (!pages.has(key)) pages.set(key, url.href);
    const strength = docsStrength(segments, url.hostname);
    if (strength !== null) docs.add(key);
    if (strength === 'unmistakable') sure.add(key);
  }
  return { pages, docs, sure, listed: listed.length };
}

interface Listing {
  keys: Set<string>;
  unread: number;          // linked llms files that could not be read
  more: boolean;           // there are more files than are read
  full: boolean;           // an llms-full.txt is linked
}

async function readLinked(ctx: SiteContext, url: string): Promise<{ finalUrl: string; body: string } | null> {
  try {
    const response = await readAddress(ctx, url, { known: LLMS_NAME });
    requireAnswer(response);
    return response.truncated || notTextFile(response) !== null ? null : response;
  } catch {
    return null;
  }
}

// what llms.txt lists, with the llms files that it links, and those that they link
async function listingOf(ctx: SiteContext, first: { finalUrl: string; body: string }): Promise<Listing> {
  const listing: Listing = { keys: new Set(), unread: 0, more: false, full: false };
  const files = [new URL('/llms.txt', ctx.site).href];
  const known = new Set(files);
  for (let index = 0; index < files.length; index += 1) {
    const file = index === 0 ? first : await readLinked(ctx, files[index]!);
    if (file === null) {
      listing.unread += 1;
      continue;
    }
    const links = linksOf(readMarkdown(file.body)).map((link) => link.address);
    for (const link of webAddresses(links, file.finalUrl)) {
      const url = new URL(link);
      if (!onSite(ctx, url)) continue;
      listing.keys.add(keyOf(segmentsOf(url)));
      if (!LLMS_FILE.test(url.pathname) || known.has(link)) continue;
      listing.full ||= /\/llms-full\.txt$/i.test(url.pathname);
      known.add(link);
      if (files.length === FILES) listing.more = true;
      else files.push(link);
    }
  }
  return listing;
}

// true when a page above this one is listed
function inSection(key: string, listed: Set<string>): boolean {
  const segments = key.split('/', SECTION_DEPTH + 1);
  return segments.slice(0, -1).some((_, index) => listed.has(segments.slice(0, index + 1).join('/')));
}

type Entry = [key: string, page: string];
interface Tally { total: number; missing: Entry[]; covered: number; sectioned: number }

function tally(judged: Entry[], keys: Set<string>): Tally {
  const missing = judged.filter(([key]) => !keys.has(key));
  return {
    total: judged.length, missing, covered: judged.length - missing.length,
    sectioned: missing.filter(([key]) => inSection(key, keys)).length,
  };
}

// fewer than half are listed, or in a section that is
function isPoor({ total, missing, sectioned }: Tally): boolean {
  const absent = missing.length - sectioned;
  return absent * 2 > total && absent >= ENOUGH_DOCS;
}

export const llmsTxtCoverage: Check = {
  rule: 'llms-txt-coverage',
  judges: 'site',
  async run(ctx) {
    const llms = await readLlmsTxt(ctx);
    if (llms.why !== null) return { status: 'skip', message: `no llms.txt to read: ${llms.url} ${llms.why}` };
    let found: SitePages | null;
    try {
      found = await sitePages(ctx);
    } catch (error) {
      if (!(error instanceof EmptySitemap)) throw error;
      return { status: 'skip', message: `no page to count: ${error.message}` };
    }
    if (found === null) return { status: 'skip', message: 'no sitemap to compare llms.txt with' };
    const { pages, docs, sure, listed } = found;
    if (pages.size === 0) return { status: 'skip', message: 'no page of the sitemap is one that llms.txt should list' };

    const { keys, unread, more, full } = await listingOf(ctx, llms);
    if (keys.size === 0) {
      return { status: 'warn', message: `${llms.url} has no link on the site, so it lists none of the ${pages.size} pages of the sitemap` };
    }
    const all = tally([...pages].filter(([key]) => docs.size < ENOUGH_DOCS || docs.has(key)), keys);
    const poor = isPoor(all) && unread === 0 && !more && !full;
    const surest = tally([...pages].filter(([key]) => sure.has(key)), keys);
    const fails = poor && isPoor(surest);
    const { total, missing, covered, sectioned } = fails ? surest : all;

    const noun = total < pages.size ? 'documentation pages' : 'pages';
    let message = `${llms.url}: ${covered} of ${total} ${noun} of the sitemap are listed`;
    if (sectioned > 0) message += `, and ${sectioned} are in sections that it lists`;
    if (missing.length > 0) message += `; missing: ${missing.slice(0, 5).map(([, page]) => cut(page)).join(', ')}`;
    if (listed > COMPARED) message += `; compared ${COMPARED} of ${listed} sitemap addresses`;
    if (unread > 0) message += `; ${unread} linked llms ${unread === 1 ? 'file' : 'files'} could not be read`;
    if (more) message += `; only ${FILES} llms files are read`;
    if (full) message += '; llms-full.txt may hold the text of the others';

    // 95% or more, in whole numbers
    if (covered * 100 >= total * 95) return { status: 'pass', message };
    if (fails) return { status: 'fail', message };
    if (poor) message += '; too few of the missing pages are documentation beyond doubt, so not failed';
    return { status: 'warn', message };
  },
};
