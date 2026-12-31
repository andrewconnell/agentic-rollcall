// Which sitemaps a site has.
import { notTextFile, type SiteContext } from './check.ts';
import { readFile } from './files.ts';
import { sitemapLocations, webUrl } from './pages.ts';
import { parseRobots } from './robots.ts';

// how many of the sitemaps robots.txt names are asked for
const NAMED = 50;

/** The sitemaps that robots.txt names, at most 50. Throws when robots.txt cannot be read. */
export async function namedByRobots(ctx: SiteContext): Promise<string[]> {
  const robots = await readFile(ctx, '/robots.txt');
  return (notTextFile(robots) === null ? parseRobots(robots.body).sitemaps : [])
    .map((value) => webUrl(URL.parse(value, ctx.site)?.href ?? ''))
    .filter((url): url is URL => url !== null)
    .map((url) => url.href)
    .slice(0, NAMED);
}

/** True for a sitemap or index with a root element that is closed, and at least one location with text. */
export function listsUrls(body: string): boolean {
  const { xml, locs } = sitemapLocations(body);
  const root = /<(urlset|sitemapindex)[\s>]/.exec(xml)?.[1];
  return root !== undefined && xml.includes(`</${root}>`) && locs.some((loc) => loc !== '');
}
