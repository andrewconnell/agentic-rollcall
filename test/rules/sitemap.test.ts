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

  it.each(['/book-sitemap.xml', '/download-sitemap.xml', '/address-sitemap.xml', '/sitemaps/orders.xml', '/sitemaps/updates.xml', '/downloads/sitemap.xml'])(
    'passes a sitemap that robots.txt names, whatever its words: %s', async (path) => {
      await expect(judge('sitemap', { '/robots.txt': named(path), [path]: { body: urlset } })).resolves.toHaveProperty('status', 'pass');
    });

  it('does not read sitemap lines from an HTML robots.txt', async () => {
    const finding = await judge('sitemap', {
      '/robots.txt': { body: `<html>\n${named('/other.xml').body}`, type: 'text/html' }, '/other.xml': { body: urlset },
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

  it.each<[string, typeof HUGE | Error]>([['is rejected', new Error('reset')], ['is over 5 MB', HUGE]])(
    'passes on a good sitemap after one that %s', async (_, bad) => {
      await expect(judge('sitemap', {
        '/robots.txt': named('/bad.xml', '/s.xml'), '/bad.xml': bad, '/s.xml': { body: urlset },
      })).resolves.toMatchObject({ status: 'pass' });
    });

  it.each([429, 500, 503])('cannot judge a sitemap that answers %i, unless another one passes', async (status) => {
    await expect(judge('sitemap', { '/sitemap.xml': { status } }))
      .rejects.toThrow(`https://a.test/sitemap.xml answered ${status}`);
    await expect(judge('sitemap', {
      '/robots.txt': named('/busy.xml', '/s.xml'), '/busy.xml': { status }, '/s.xml': { body: urlset },
    })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each<[string, { status: number } | Error]>([
    ['https://a.test/robots.txt answered 503', { status: 503 }], ['reset', new Error('reset')],
  ])('looks at the usual address when robots.txt cannot be read: %s', async (why, robots) => {
    await expect(judge('sitemap', { '/robots.txt': robots, '/sitemap.xml': { body: urlset } }))
      .resolves.toMatchObject({ status: 'pass' });
    // robots.txt may name one
    await expect(judge('sitemap', { '/robots.txt': robots })).rejects.toThrow(why);
  });

  it('gives the first problem when no candidate passes', async () => {
    await expect(judge('sitemap', {
      '/robots.txt': named('/a.xml', '/b.xml.gz', '/c.xml'), '/a.xml': new Error('reset'),
    })).rejects.toThrow('reset');
  });

  it('does not ask for a sitemap named with a user name or password', async () => {
    const { ctx, asked } = context({
      '/robots.txt': named('https://user@a.test/u.xml', 'https://:secret@a.test/p.xml'),
    });
    const check = CHECKS.get('sitemap')!;
    if (check.judges !== 'site') throw new Error('not a site check');
    await expect(check.run(ctx)).resolves.toEqual({
      status: 'fail', message: 'no sitemap: https://a.test/sitemap.xml answered 404',
    });
    expect(asked).toEqual(['https://a.test/robots.txt', 'https://a.test/sitemap.xml']);
  });

  it('cannot judge a sitemap over 5 MB or a failed request', async () => {
    await expect(judge('sitemap', { '/sitemap.xml': HUGE })).rejects.toThrow('sitemap.xml is larger than 5 MB');
    await expect(judge('sitemap', { '/sitemap.xml': new Error('reset') })).rejects.toThrow('reset');
  });
});
