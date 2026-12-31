import { describe, expect, it } from 'vitest';
import { context, HUGE, judge, SITE, type Canned } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const urlset = (paths: string[]): string =>
  `<urlset>${paths.map((path) => `<url><loc>${new URL(path, SITE).href}</loc></url>`).join('')}</urlset>`;
const list = (addresses: string[]): string => `# T\n${addresses.map((each) => `- [a](${each})`).join('\n')}`;
const numbered = (count: number, base = '/docs/p'): string[] => Array.from({ length: count }, (_, i) => `${base}${i}`);
const URL_OF = `${SITE}llms.txt`;

const run = (pages: string[], links: string[], files: Record<string, Canned> = {}) => judge('llms-txt-coverage', {
  '/sitemap.xml': { body: urlset(pages) }, '/llms.txt': { body: list(links) }, ...files,
});

describe('llms-txt-coverage', () => {
  it('passes when 95% of the pages are listed', async () => {
    const pages = numbered(20);
    await expect(run(pages, pages.slice(1))).resolves.toEqual({
      status: 'pass', message: `${URL_OF}: 19 of 20 pages of the sitemap are listed; missing: ${SITE}docs/p0`,
    });
    await expect(run(pages, pages)).resolves.toEqual({
      status: 'pass', message: `${URL_OF}: 20 of 20 pages of the sitemap are listed`,
    });
  });

  it('warns below 95%', async () => {
    const pages = numbered(19);
    await expect(run(pages, pages.slice(1))).resolves.toMatchObject({ status: 'warn' });
  });

  it('warns at half, and fails below it', async () => {
    const pages = numbered(20);
    await expect(run(pages, pages.slice(10))).resolves.toMatchObject({ status: 'warn' });
    await expect(run(pages, pages.slice(11))).resolves.toMatchObject({ status: 'fail' });
  });

  it('fails only when 10 or more pages are missing, and names 5', async () => {
    await expect(run(numbered(9), ['/other'])).resolves.toMatchObject({ status: 'warn' });
    await expect(run(numbered(10), ['/other'])).resolves.toEqual({
      status: 'fail',
      message: `${URL_OF}: 0 of 10 pages of the sitemap are listed; missing: ${numbered(5).map((p) => new URL(p, SITE).href).join(', ')}`,
    });
  });

  it('warns for an llms.txt with no link on the site', async () => {
    await expect(run(numbered(10), ['https://b.test/x'])).resolves.toEqual({
      status: 'warn', message: `${URL_OF} has no link on the site, so it lists none of the 10 pages of the sitemap`,
    });
  });

  it.each([
    ['/docs/a/', '/docs/a'],
    ['/docs/a', '/docs/a.md'],
    ['/docs/a', '/docs/a.mdx'],
    ['/docs/a', '/docs/a.html.md'],
    ['/docs/a.html', '/docs/a'],
    ['/docs/a.htm', '/docs/a.txt'],
    ['/docs/a/', '/docs/a/index.html'],
    ['/docs/a/', '/docs/a/index.html.md'],
    ['/docs/a/index.html', '/docs/a/index.md'],
    ['/Docs/A', '/docs/a'],
    ['/docs/%E3%81%82', '/docs/あ.md'],
    ['/docs/100%', '/docs/100%.md'],
    ['/fr/docs/a', '/docs/a'],
    ['/docs/zh-Hant-TW/a', '/docs/en/a'],
    ['/docs/v2.1.x/a', '/docs/latest/a'],
    ['/docs/1.0/a', '/docs/a'],
    ['/docs/a', 'http://www.a.test/docs/a#top'],
    ['/docs/a?x=1', '/docs/a'],
  ])('counts %s as listed by %s', async (page, link) => {
    await expect(run([page], [link])).resolves.toMatchObject({
      status: 'pass', message: expect.stringContaining('1 of 1 pages'),
    });
  });

  it('counts each page once, whatever its translations and versions', async () => {
    const languages = ['', 'de', 'es', 'fr', 'it', 'ja', 'ko', 'pt-br', 'ru', 'zh-cn'];
    const pages = languages.flatMap((language) => ['v1', 'v2', 'next'].flatMap(
      (version) => numbered(12, `/${language}/docs/${version}/p`.replace('//', '/'))));
    await expect(run(pages, numbered(12, '/docs/v2/p'))).resolves.toMatchObject({
      status: 'pass', message: `${URL_OF}: 12 of 12 pages of the sitemap are listed`,
    });
  });

  it('takes the language after a product and after the word for documentation', async () => {
    const under = (base: string): string[] =>
      ['en', 'fr', 'de', 'ja'].flatMap((language) => numbered(30, `${base}/${language}/page-`));
    for (const base of ['/product/docs', '/a/b/c/docs']) {
      await expect(run(under(base), numbered(30, `${base}/en/page-`))).resolves.toEqual({
        status: 'pass', message: `${URL_OF}: 30 of 30 pages of the sitemap are listed`,
      });
    }
    // deeper down, it is a part of the page
    await expect(run(['/docs/a/b/fr/x'], ['/docs/a/b/x'])).resolves.toMatchObject({ status: 'warn' });
  });

  it('counts no home page, blog, tag, author, pagination or other page that is no documentation', async () => {
    const others = [
      '/', '/index.html', '/de/', '/blog/x', '/blog.html', '/tags/a', '/category/b', '/author/c', '/page/2', '/pricing',
      '/legal/x', '/docs/changelog', '/release-notes', '/404.html', '/About-Us',
    ];
    await expect(run([...others, '/docs/a'], ['/docs/a'])).resolves.toMatchObject({
      status: 'pass', message: `${URL_OF}: 1 of 1 pages of the sitemap are listed`,
    });
  });

  it('counts no page on another host, and takes www for the site', async () => {
    await expect(run(['https://b.test/docs/x', 'https://www.a.test/docs/a'], ['/docs/a'])).resolves.toMatchObject({
      status: 'pass', message: `${URL_OF}: 1 of 1 pages of the sitemap are listed`,
    });
  });

  it('reads the sitemaps that robots.txt names, and their children', async () => {
    const { ctx, asked } = context({
      '/robots.txt': { body: 'Sitemap: /none.xml\nSitemap: /index.xml' },
      '/index.xml': { body: `<sitemapindex><sitemap><loc>${SITE}one.xml</loc></sitemap></sitemapindex>` },
      '/one.xml': { body: urlset(['/docs/a']) },
      '/llms.txt': { body: list(['/docs/a']) },
    });
    const check = CHECKS.get('llms-txt-coverage')!;
    await expect(check.judges === 'site' && check.run(ctx)).resolves.toMatchObject({ status: 'pass' });
    expect(asked).toEqual([URL_OF, `${SITE}robots.txt`, `${SITE}none.xml`, `${SITE}index.xml`, `${SITE}one.xml`]);
  });

  describe('files that llms.txt links', () => {
    const pages = numbered(20);
    const nested = (answer: Canned) => run(pages, ['/docs/llms.txt'], { '/docs/llms.txt': answer });

    it('reads those named llms.txt or llms-*.txt, and those that they link', async () => {
      await expect(run(pages, ['/docs/llms.txt', '/notes.txt'], {
        '/docs/llms.txt': { body: list([...pages.slice(0, 10), 'llms-more.txt']) },
        '/docs/llms-more.txt': { body: list([...pages.slice(10), '/llms.txt']) },
      })).resolves.toMatchObject({ status: 'pass' });
    });

    it('reads one that is linked with www', async () => {
      await expect(run(pages, ['https://www.a.test/docs/llms.txt'], {
        'https://www.a.test/docs/llms.txt': { body: list(pages.map((each) => new URL(each, SITE).href)) },
      })).resolves.toMatchObject({ status: 'pass' });
    });

    it.each<[string, Canned]>([
      ['answers 503', { status: 503 }], ['answers 404', { status: 404 }], ['is rejected', new Error('reset')],
      ['is over 5 MB', HUGE], ['is HTML', { body: '<!doctype html>', type: 'text/html' }],
    ])('does not fail when one %s', async (_, answer) => {
      await expect(nested(answer)).resolves.toMatchObject({
        status: 'warn', message: expect.stringContaining('1 linked llms file could not be read'),
      });
    });

    it('counts the files that could not be read', async () => {
      await expect(run(pages, ['/a/llms.txt', '/b/llms.txt'])).resolves.toMatchObject({
        status: 'warn', message: expect.stringContaining('2 linked llms files could not be read'),
      });
    });

    it('reads 20 files in all, and does not fail when there are more', async () => {
      const files = numbered(20, '/s/llms-');
      const answers = Object.fromEntries(files.map((file) => [`${file}.txt`, { body: '# T' }]));
      const { ctx, asked } = context({
        '/sitemap.xml': { body: urlset(pages) },
        '/llms.txt': { body: list(files.map((file) => `${file}.txt`)) }, ...answers,
      });
      const check = CHECKS.get('llms-txt-coverage')!;
      await expect(check.judges === 'site' && check.run(ctx)).resolves.toMatchObject({
        status: 'warn', message: expect.stringContaining('only 20 llms files are read'),
      });
      expect(asked.filter((url) => url.includes('/s/'))).toHaveLength(19);
      await expect(run(pages, files.slice(0, 19).map((file) => `${file}.txt`), answers))
        .resolves.toMatchObject({ status: 'fail' });
    });

    it('does not fail a site whose llms.txt links an llms-full.txt', async () => {
      await expect(run(pages, ['/llms-full.txt'], { '/llms-full.txt': { body: '# All the text' } })).resolves.toEqual({
        status: 'warn',
        message: expect.stringMatching(/0 of 20 pages.*; llms-full\.txt may hold the text of the others$/),
      });
    });
  });

  it('does not fail pages of a section that llms.txt lists', async () => {
    const pages = [...numbered(30, '/docs/guides/p'), ...numbered(2, '/docs/api/p')];
    await expect(run(pages, ['/docs/guides/', '/docs/api.md'])).resolves.toEqual({
      status: 'warn',
      message: expect.stringContaining('0 of 32 pages of the sitemap are listed, and 32 are in sections that it lists'),
    });
  });

  it('takes no home page for a section', async () => {
    await expect(run(numbered(10), ['/'])).resolves.toMatchObject({ status: 'fail' });
  });

  describe('a site that is mostly posts', () => {
    const key = numbered(20, '/key');

    it.each(['/blog/post-', '/posts/post-', '/articles/a', '/article/a', '/post/p', '/2024/05/post-'])(
      'counts no page under %s', async (base) => {
        await expect(run([...key, ...numbered(2_000, base)], key)).resolves.toEqual({
          status: 'pass', message: `${URL_OF}: 20 of 20 pages of the sitemap are listed`,
        });
      });

    it('does not fail posts at the root, which no address tells from documentation', async () => {
      await expect(run([...key, ...numbered(2_000, '/post-')], key)).resolves.toMatchObject({
        status: 'warn',
        message: expect.stringMatching(/20 of 2020 pages.*; too few of the missing pages are documentation beyond doubt, so not failed$/),
      });
    });

    it('takes a year without a month for no date', async () => {
      await expect(run(numbered(10, '/docs/2024/p'), ['/other'])).resolves.toMatchObject({ status: 'fail' });
      await expect(run(['/docs/2024'], ['/docs/2024'])).resolves.toMatchObject({ status: 'pass' });
    });
  });

  describe('documentation pages', () => {
    const posts = numbered(200, '/post-');

    it('are judged alone when there are 10 or more', async () => {
      const docs = numbered(40);
      await expect(run([...docs, ...posts], docs.slice(21))).resolves.toMatchObject({
        status: 'fail', message: expect.stringContaining('19 of 40 documentation pages of the sitemap are listed'),
      });
      await expect(run([...docs, ...posts], docs)).resolves.toMatchObject({ status: 'pass' });
      await expect(run([...docs, ...posts], docs.slice(3))).resolves.toMatchObject({ status: 'warn' });
    });

    it('do not fail the site when there are fewer than 10', async () => {
      await expect(run([...numbered(9), ...posts], ['/other'])).resolves.toMatchObject({ status: 'warn' });
      await expect(run([...numbered(10), ...posts], ['/other'])).resolves.toMatchObject({ status: 'fail' });
    });

    it.each([
      'docs', 'doc', 'documentation', 'reference',
    ])('are those under /%s', async (segment) => {
      await expect(run(numbered(10, `/x/${segment}/p`), ['/other'])).resolves.toMatchObject({ status: 'fail' });
    });

    it.each(['api', 'manual', 'guide', 'guides', 'learn', 'help', 'kb', 'tutorial', 'tutorials', 'developers'])(
      'are likely those under /%s, which are judged alone and fail no site', async (segment) => {
        await expect(run([...numbered(10, `/x/${segment}/p`), ...posts], ['/other'])).resolves.toMatchObject({
          status: 'warn', message: expect.stringContaining('0 of 10 documentation pages'),
        });
      });

    it('do not fail a travel site that lists its key page', async () => {
      await expect(run(['/travel', ...numbered(30, '/travel/guide/city-')], ['/travel/guide/city-0'])).resolves
        .toMatchObject({ status: 'warn', message: expect.stringMatching(/1 of 30 .*so not failed$/) });
    });

    it.each([
      ['a product with pages under /api', numbered(12, '/api/product-')],
      ['a shop with the manuals of its goods', numbered(30, '/shop/gearbox/manual/p')],
    ])('do not fail %s and a short llms.txt', async (_, pages) => {
      await expect(run(['/start', ...pages], ['/start', pages[0]!])).resolves.toMatchObject({ status: 'warn' });
    });

    it('fail the site by those beyond doubt alone, and only when all together are poorly listed', async () => {
      const guides = numbered(30, '/guides/g');
      await expect(run([...guides, ...numbered(12)], numbered(12))).resolves.toMatchObject({ status: 'warn' });
      await expect(run([...guides, ...numbered(12)], guides)).resolves.toMatchObject({ status: 'warn' });
      await expect(run([...guides, ...numbered(12)], ['/other'])).resolves.toMatchObject({
        status: 'fail', message: expect.stringContaining('0 of 12 documentation pages'),
      });
    });

    it.each(['docs', 'developer', 'developers'])('are all of a %s. host', async (label) => {
      const site = `https://${label}.a.test/`;
      const pages = numbered(10, '/p').map((path) => `${site}${path.slice(1)}`);
      await expect(judge('llms-txt-coverage', {
        [`${site}sitemap.xml`]: { body: urlset(pages) }, [`${site}llms.txt`]: { body: list(['/other']) },
      }, site)).resolves.toMatchObject({ status: 'fail' });
    });
  });

  it.each(['go-sdk', 'js-sdk', 'ui-kit', 'on-prem', 'go', 'ai', 'ui-ux'])(
    'takes %s for a part of the page, not a language', async (segment) => {
      await expect(run([`/docs/${segment}/a`], ['/docs/a'])).resolves.toMatchObject({
        message: expect.stringContaining('0 of 1 pages'),
      });
    });

  it.each(['fr', 'pt-BR', 'zh_Hans', 'sr-Latn-RS'])('takes %s for a language', async (segment) => {
    await expect(run([`/${segment}/docs/a`], ['/docs/a'])).resolves.toMatchObject({ status: 'pass' });
  });

  it('skips a sitemap index whose sitemaps list nothing', async () => {
    await expect(run([], ['/docs/a'], {
      '/sitemap.xml': { body: `<sitemapindex><sitemap><loc>${SITE}one.xml</loc></sitemap></sitemapindex>` },
      '/one.xml': { body: '<urlset></urlset>' },
    })).resolves.toEqual({
      status: 'skip', message: `no page to count: the sitemap ${SITE}sitemap.xml lists no pages`,
    });
  });

  it('compares at most 50,000 sitemap addresses, in under 2 seconds', async () => {
    const pages = numbered(50_001);
    const started = performance.now();
    const finding = await run(pages, numbered(100));
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(finding.message).toContain('100 of 50000 pages');
    expect(finding.message).toContain('compared 50000 of 50001 sitemap addresses');
  });

  it.each<[string, Record<string, Canned>, string]>([
    ['no llms.txt', { '/llms.txt': { status: 404 } }, 'no llms.txt to read'],
    ['no sitemap', { '/sitemap.xml': { status: 404 } }, 'no sitemap'],
    ['only a sitemap on another host', { '/sitemap.xml': { body: urlset(['https://b.test/a']) } }, 'no page of the sitemap'],
    ['only a home page', { '/sitemap.xml': { body: urlset(['/']) } }, 'no page of the sitemap'],
  ])('skips a site with %s', async (_, files, why) => {
    await expect(run(['/docs/a'], ['/docs/a'], files)).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining(why),
    });
  });

  it.each<[string, Record<string, Canned>, string]>([
    ['robots.txt cannot be read', { '/robots.txt': { status: 503 } }, 'robots.txt answered 503'],
    ['the sitemap cannot be read', { '/sitemap.xml': { status: 500 } }, 'sitemap.xml answered 500'],
    ['the sitemap is gzipped', { '/robots.txt': { body: 'Sitemap: /s.xml.gz' } }, 'is gzipped'],
    ['a child sitemap is missing', {
      '/sitemap.xml': { body: `<sitemapindex><sitemap><loc>${SITE}gone.xml</loc></sitemap></sitemapindex>` },
    }, 'gone.xml answered 404'],
  ])('cannot judge when %s', async (_, files, why) => {
    await expect(run(['/docs/a'], ['/docs/a'], files)).rejects.toThrow(why);
  });
});
