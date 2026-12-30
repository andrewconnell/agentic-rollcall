import { notTextFile, readFile, type Check, type SiteContext } from '../own/check.ts';
import { sitemapLocations } from '../own/pages.ts';
import { parseRobots } from '../own/robots.ts';

// how many of the sitemaps robots.txt names are asked for
const NAMED = 50;

// those robots.txt names, or else the usual address
async function candidates(ctx: SiteContext): Promise<string[]> {
  const robots = await readFile(ctx, '/robots.txt');
  const named = (notTextFile(robots) === null ? parseRobots(robots.body).sitemaps : [])
    .map((value) => URL.parse(value, ctx.site))
    .filter((url): url is URL => url !== null && ['http:', 'https:'].includes(url.protocol))
    .map((url) => url.href);
  return named.length === 0 ? [new URL('/sitemap.xml', ctx.site).href] : named.slice(0, NAMED);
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
    let gzipped: string | undefined;
    for (const url of await candidates(ctx)) {
      if (/\.gz$/i.test(new URL(url).pathname)) {
        gzipped = url;
        continue;
      }
      const response = await readFile(ctx, url);
      if (response.status === 200 && listsUrls(response.body)) {
        return { status: 'pass', message: `${url} is a sitemap that lists URLs` };
      }
      const without = response.status === 200 ? ' without a sitemap that lists a URL' : '';
      failed.push(`${url} answered ${response.status}${without}`);
    }
    // it may be a good one, so the site cannot be said to have none
    if (gzipped !== undefined) throw new Error(`the sitemap ${gzipped} is gzipped, which is not supported`);
    return { status: 'fail', message: `no sitemap: ${failed.join('; ')}` };
  },
};
