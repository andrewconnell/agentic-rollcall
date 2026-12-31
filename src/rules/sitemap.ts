import { type Check } from '../own/check.ts';
import { readFile, readSitemap } from '../own/files.ts';
import { listsUrls, namedByRobots } from '../own/sitemaps.ts';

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
        const response = await (named.length === 0 ? readFile : readSitemap)(ctx, url);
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
