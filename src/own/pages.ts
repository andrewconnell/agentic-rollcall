// The pages the own scanner reads: the caller's list, then what the
// sitemap adds after its filters and sample, each page once.
import { pageKey } from '../consolidate.ts';
import type { HeldPages } from '../types.ts';
import { cut } from './check.ts';
import type { OwnOptions, SitemapSource } from './config.ts';
import type { Fetched, Fetcher } from './fetcher.ts';
import { readSitemap } from './files.ts';
import { compilePattern } from './patterns.ts';
import { refusalOfHop } from './refusal.ts';

// how sitemapPages asks for a sitemap
interface Getter { get(url: string): Promise<{ status: number; body: string; truncated?: boolean }> }

// how many levels of sitemaps are followed below the one the caller names
const DEPTH = 2;
// how many sitemaps the indexes may name, all together
const CHILDREN = 50;

// A location holds no '<', so no match reaches past the next tag and a
// hostile file cannot make either expression backtrack over the rest of it.
const LOC = /<loc\s*>(?:\s*<!\[CDATA\[([^<]*?)\]\]>\s*|([^<]*))<\/loc\s*>/g;
// one that never closes takes the rest of the file
const COMMENT = /<!--[\s\S]*?(?:-->|$)/g;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeXml(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g, (whole, decimal, hex, name) => {
    if (name !== undefined) return ENTITIES[name]!;
    const code = decimal === undefined ? parseInt(hex, 16) : parseInt(decimal, 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

/** The locations a sitemap or sitemap index names, comments left out. */
export function sitemapLocations(text: string): { xml: string; locs: string[] } {
  const xml = text.replace(COMMENT, '');
  const locs = Array.from(xml.matchAll(LOC), (match) =>
    match[1]?.trim() ?? decodeXml(match[2]!.trim()));
  return { xml, locs };
}

/** The URL of a location, when it is one the scanner may name in a report. */
export function webUrl(text: string): URL | null {
  const url = URL.parse(text);
  if (url === null || !['http:', 'https:'].includes(url.protocol)) return null;
  return url.username === '' && url.password === '' ? url : null;
}

/** Sitemaps that could be read, and that name no page. */
export class EmptySitemap extends Error {}

/** Every page location of the sitemaps, and of those that an index among them names. */
export async function sitemapPages(roots: string[], fetcher: Getter): Promise<string[]> {
  const found: string[] = [];
  const seen = new Set(roots);
  const named = seen.size;
  const read = async (root: string, url: string, depth: number): Promise<void> => {
    if (/\.gz$/i.test(new URL(url).pathname)) {
      throw new Error(`the sitemap ${url} is gzipped, which is not supported`);
    }
    const { status, body, truncated } = await fetcher.get(url);
    if (status !== 200) throw new Error(`the sitemap ${url} answered ${status}`);
    if (truncated) throw new Error(`the sitemap ${url} is larger than 5 MB`);
    const { xml, locs } = sitemapLocations(body);
    if (!/<sitemapindex[\s>]/.test(xml)) {
      for (const loc of locs) found.push(loc);
      return;
    }
    if (depth === DEPTH) throw new Error(`the sitemap ${url} is nested too deeply`);
    for (const loc of locs) {
      const next = webUrl(loc)?.href;
      if (next === undefined || seen.has(next)) continue;
      // `seen` holds the roots too
      if (seen.size - named >= CHILDREN) throw new Error(`the sitemap ${root} names more than ${CHILDREN} sitemaps`);
      seen.add(next);
      await read(root, next, depth + 1);
    }
  };
  for (const root of new Set(roots)) await read(root, root, 0);
  if (found.length === 0) throw new EmptySitemap(`the sitemap ${roots[0]!} lists no pages`);
  return found;
}

function unique(urls: string[]): string[] {
  const pages = new Map<string, string>();
  for (const url of urls) {
    const key = pageKey(url);
    if (!pages.has(key)) pages.set(key, url);
  }
  return [...pages.values()];
}

function filtered(urls: URL[], { include, exclude }: SitemapSource): URL[] {
  const included = include.map(compilePattern);
  const excluded = exclude.map(compilePattern);
  return urls.filter(({ pathname }) =>
    (included.length === 0 || included.some((matches) => matches(pathname)))
    && !excluded.some((matches) => matches(pathname)));
}

// Takes from each first path segment in turn, so that a section with many
// pages does not crowd out the rest. Sorted, so that the order of the
// sitemap does not change the answer.
function spread(urls: string[], size: number): string[] {
  const groups = new Map<string, string[]>();
  for (const url of [...urls].sort()) {
    const segment = new URL(url).pathname.split('/')[1]!;
    const group = groups.get(segment);
    if (group === undefined) groups.set(segment, [url]);
    else group.push(url);
  }
  const queues = [...groups.keys()].sort().map((segment) => groups.get(segment)!);
  const picked: string[] = [];
  for (let turn = 0; picked.length < Math.min(size, urls.length); turn += 1) {
    for (const queue of queues) {
      if (turn < queue.length && picked.length < size) picked.push(queue[turn]!);
    }
  }
  return picked;
}

// Without a list, a sitemap which selects nothing would leave nothing to scan. The caller did not
// choose its pages one by one, so each is held to the test of a page that a link leads to
async function fromSitemap(
  source: SitemapSource, site: string, fetcher: Pick<Fetcher, 'get'>, list: string[],
): Promise<{ matches: string[]; held?: HeldPages }> {
  const alone = list.length === 0;
  const { host } = new URL(source.url);
  // the caller chose the first address, and the sitemap those that it names
  const get = (url: string): Promise<Fetched> => (url === source.url ? fetcher.get(url) : readSitemap({ site, fetcher }, url, host));
  const entries = (await sitemapPages([source.url], { get }))
    .map(webUrl)
    .filter((url): url is URL => url !== null && `${url.origin}/` === site);
  const kept = unique(filtered(entries, source).map((url) => url.href));
  if (alone && entries.length === 0) throw new Error(`the sitemap ${source.url} lists no page on ${site}`);
  if (alone && kept.length === 0) throw new Error(`no page of the sitemap ${source.url} matches the filters`);
  const listed = new Set(list.map(pageKey));
  const refused = kept.flatMap((url) => {
    const why = listed.has(pageKey(url)) ? null : refusalOfHop(new URL(url))?.why ?? null;
    return why === null ? [] : [{ url, why }];
  });
  const [first] = refused;
  const left = new Set(refused.map(({ url }) => url));
  const asked = kept.filter((url) => !left.has(url));
  if (alone && asked.length === 0) throw new Error(`no page of the sitemap ${source.url} is asked, such as ${cut(first!.url)}: ${first!.why}`);
  return {
    matches: source.sample === null ? asked : spread(asked, source.sample),
    ...(first !== undefined && { held: { count: refused.length, url: cut(first.url), why: first.why } }),
  };
}

// the pages of a run, and how many more there were past `maxPages`
// `held`: those of the sitemap that are not asked, for their address
export interface PageChoice { pages: string[]; dropped: number; held?: HeldPages }

/** Throws Error with a plain reason when a sitemap cannot be used. */
export async function selectPages(own: OwnOptions, fetcher: Pick<Fetcher, 'get'>): Promise<PageChoice> {
  const { list, sitemap } = own.pages;
  if (list.length === 0 && sitemap === null) return { pages: [own.site], dropped: 0 };
  const { matches, held } = sitemap === null ? { matches: [], held: undefined } : await fromSitemap(sitemap, own.site, fetcher, list);
  const found = unique([...list, ...matches]);
  const pages = found.slice(0, own.maxPages);
  return { pages, dropped: found.length - pages.length, ...(held !== undefined && { held }) };
}
