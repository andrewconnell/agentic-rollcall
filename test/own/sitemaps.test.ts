import { describe, expect, it } from 'vitest';
import { context } from '../rules/context.ts';
import { listsUrls, namedByRobots } from '../../src/own/sitemaps.ts';

const named = (...urls: string[]) => ({ body: `User-agent: *\n${urls.map((url) => `Sitemap: ${url}`).join('\n')}` });

describe('namedByRobots', () => {
  it('gives the web addresses that robots.txt names, resolved against the site', async () => {
    const { ctx } = context({
      '/robots.txt': named('/a.xml', 'ftp://a.test/s', 'http://[', 'https://user@a.test/u.xml', 'https://b.test/b.xml'),
    });
    await expect(namedByRobots(ctx)).resolves.toEqual(['https://a.test/a.xml', 'https://b.test/b.xml']);
  });

  it('gives at most 50', async () => {
    const { ctx } = context({ '/robots.txt': named(...Array.from({ length: 51 }, (_, i) => `/${i}.xml`)) });
    await expect(namedByRobots(ctx)).resolves.toHaveLength(50);
  });

  it('gives none without a robots.txt', async () => {
    await expect(namedByRobots(context({}).ctx)).resolves.toEqual([]);
  });

  it('throws when robots.txt cannot be read', async () => {
    await expect(namedByRobots(context({ '/robots.txt': { status: 503 } }).ctx)).rejects.toThrow('answered 503');
  });
});

describe('listsUrls', () => {
  it.each([
    ['<urlset><url><loc>https://a.test/</loc></url></urlset>', true],
    ['<sitemapindex><sitemap><loc>https://a.test/s</loc></sitemap></sitemapindex>', true],
    ['<urlset></urlset>', false],
    ['<urlset><url><loc>https://a.test/</loc></url>', false],
    ['<p><loc>https://a.test/</loc></p>', false],
  ])('takes %s for %s', (body, lists) => {
    expect(listsUrls(body)).toBe(lists);
  });
});
