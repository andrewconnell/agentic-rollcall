import { describe, expect, it } from 'vitest';
import { context, HUGE, judge } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const urlset = '<?xml version="1.0"?><urlset><url><loc>https://a.test/x</loc></url></urlset>';
const named = (...urls: string[]) => ({ body: `User-agent: *\n${urls.map((url) => `Sitemap: ${url}`).join('\n')}` });

describe('sitemap', () => {
  it('passes /sitemap.xml when robots.txt names none', async () => {
    await expect(judge('sitemap', { '/sitemap.xml': { body: urlset } })).resolves.toEqual({
      status: 'pass', message: 'https://a.test/sitemap.xml is a sitemap that lists URLs',
    });
  });

  it('asks only the sitemaps robots.txt names, until one is a sitemap', async () => {
    const index = '<sitemapindex><sitemap><loc><![CDATA[https://a.test/s.xml]]></loc></sitemap></sitemapindex>';
    const { ctx, asked } = context({
      '/robots.txt': named('ftp://a.test/s', 'http://[', '/none.xml', 'https://a.test/index.xml', '/never.xml'),
      '/index.xml': { body: index },
    });
    const check = CHECKS.get('sitemap')!;
    if (check.judges !== 'site') throw new Error('not a site check');
    await expect(check.run(ctx)).resolves.toMatchObject({ status: 'pass' });
    expect(asked).toEqual(['https://a.test/robots.txt', 'https://a.test/none.xml', 'https://a.test/index.xml']);
  });

  it('does not read sitemap lines from an HTML robots.txt', async () => {
    const finding = await judge('sitemap', {
      '/robots.txt': { ...named('/other.xml'), type: 'text/html' }, '/other.xml': { body: urlset },
    });
    expect(finding).toEqual({ status: 'fail', message: 'no sitemap: https://a.test/sitemap.xml answered 404' });
  });

  it.each([
    ['<urlset></urlset>'],
    ['<urlset><url><loc> </loc></url></urlset>'],
    ['<urlset><!-- <loc>https://a.test/</loc> --></urlset>'],
    ['<urlset><url><loc>https://a.test/</loc></url>'],
    ['<p><loc>https://a.test/</loc></p>'],
  ])('fails %s', async (body) => {
    await expect(judge('sitemap', { '/sitemap.xml': { body } })).resolves.toEqual({
      status: 'fail',
      message: 'no sitemap: https://a.test/sitemap.xml answered 200 without a sitemap that lists a URL',
    });
  });

  it('cannot judge a gzipped sitemap, unless another one passes', async () => {
    const robots = named('/s.xml.gz');
    await expect(judge('sitemap', { '/robots.txt': robots }))
      .rejects.toThrow('https://a.test/s.xml.gz is gzipped');
    await expect(judge('sitemap', {
      '/robots.txt': named('/s.xml.gz', '/s.xml'), '/s.xml': { body: urlset },
    })).resolves.toMatchObject({ status: 'pass' });
  });

  it('cannot judge a sitemap over 5 MB or a failed request', async () => {
    await expect(judge('sitemap', { '/sitemap.xml': HUGE })).rejects.toThrow('sitemap.xml is larger than 5 MB');
    await expect(judge('sitemap', { '/sitemap.xml': new Error('reset') })).rejects.toThrow('reset');
  });
});
