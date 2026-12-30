import { notTextFile, readFile, type Check, type SiteContext } from '../own/check.ts';
import { sitemapLocations, webUrl } from '../own/pages.ts';
import { parseRobots } from '../own/robots.ts';

// how many of the sitemaps robots.txt names are asked for
const NAMED = 50;

// those robots.txt names
async function namedByRobots(ctx: SiteContext): Promise<string[]> {
  const robots = await readFile(ctx, '/robots.txt');
  return (notTextFile(robots) === null ? parseRobots(robots.body).sitemaps : [])
    .map((value) => webUrl(URL.parse(value, ctx.site)?.href ?? ''))
    .filter((url): url is URL => url !== null)
    .map((url) => url.href)
    .slice(0, NAMED);
}

// a root element that is closed, and at least one location with text
function listsUrls(body: string): boolean {
  const { xml, locs } = sitemapLocations(body);
  const root = /<(urlset|sitemapindex)[\s>]/.exec(xml)?.[1];
  return root !== undefined && xml.includes(`</${root}>`) && locs.some((loc) => loc !== '');
}

export const sitemap: Check = {
  rule: 'sitemap',
  judges: 'site',
  async run(ctx) {
    const failed: string[] = [];
    // why the first file that could not be read was not; it may be or name a good sitemap
    let unjudged: unknown;
    const named = await namedByRobots(ctx).catch((error: unknown) => {
      unjudged = error;
      return [];
    });
    for (const url of named.length === 0 ? [new URL('/sitemap.xml', ctx.site).href] : named) {
      try {
        if (/\.gz$/i.test(new URL(url).pathname)) {
          throw new Error(`the sitemap ${url} is gzipped, which is not supported`);
        }
        const response = await readFile(ctx, url);
        if (response.status === 200 && listsUrls(response.body)) {
          return { status: 'pass', message: `${url} is a sitemap that lists URLs` };
        }
        const without = response.status === 200 ? ' without a sitemap that lists a URL' : '';
        failed.push(`${url} answered ${response.status}${without}`);
      } catch (error) {
        unjudged ??= error;
      }
    }
    // so the site cannot be said to have none
    if (unjudged !== undefined) throw unjudged;
    return { status: 'fail', message: `no sitemap: ${failed.join('; ')}` };
  },
};
