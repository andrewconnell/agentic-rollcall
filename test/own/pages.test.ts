import { describe, expect, it } from 'vitest';
import type { OwnOptions, SitemapSource } from '../../src/own/config.ts';
import type { Fetched } from '../../src/own/fetcher.ts';
import { NotReadError } from '../../src/own/files.ts';
import { selectPages, sitemapPages } from '../../src/own/pages.ts';

const SITE = 'https://a.test/';
const MAP = 'https://a.test/sitemap.xml';

const urlset = (...locs: string[]): string =>
  `<?xml version="1.0"?><urlset>${locs.map((loc) => `<url><loc>${loc}</loc></url>`).join('')}</urlset>`;
const index = (...locs: string[]): string =>
  `<sitemapindex>${locs.map((loc) => `<sitemap><loc>${loc}</loc></sitemap>`).join('')}</sitemapindex>`;
const on = (...paths: string[]): string[] => paths.map((path) => `https://a.test${path}`);

const answer = ({ url = MAP, ...over }: Partial<Fetched>): Fetched => ({
  url, finalUrl: url, status: 200, headers: new Headers(), body: '', bytes: 0, truncated: false, redirects: [], waited: 0, ...over,
});

// answers from `bodies`; a URL that is not there is a 404
function stub(bodies: Record<string, string>) {
  const asked: string[] = [];
  const get = async (url: string) => {
    asked.push(url);
    const body = bodies[url];
    return body === undefined ? answer({ url, status: 404 }) : answer({ url, body });
  };
  return { asked, get };
}

function options(
  list: string[], sitemap: Partial<SitemapSource> | null = null, maxPages = 100,
): OwnOptions {
  return {
    site: SITE, profiles: 'all', dns: [], exclude: [], addons: {}, maxPages, local: false,
    pages: { list, sitemap: sitemap && { url: MAP, include: [], exclude: [], sample: null, ...sitemap } },
  };
}

const chosen = async (...args: Parameters<typeof selectPages>): Promise<string[]> => (await selectPages(...args)).pages;
const fromMap = (xml: string, sitemap: Partial<SitemapSource> = {}): Promise<string[]> =>
  chosen(options([], sitemap), stub({ [MAP]: xml }));

describe('selectPages', () => {
  it('gives the site when there is no list and no sitemap', async () => {
    const fetcher = stub({});
    expect(await chosen(options([]), fetcher)).toEqual([SITE]);
    expect(fetcher.asked).toEqual([]);
  });

  it('gives the list without repeats, in its order', async () => {
    const list = on('/b', '/a/', '/b#top', '/a');
    expect(await chosen(options(list), stub({}))).toEqual(on('/b', '/a/'));
  });

  it('gives the list, then what the sitemap adds', async () => {
    const fetcher = stub({ [MAP]: urlset(...on('/c', '/a/', '/d', '/d')) });
    expect(await chosen(options(on('/a'), {}), fetcher)).toEqual(on('/a', '/c', '/d'));
  });

  it('refuses a sitemap that was cut off', async () => {
    const get = async () => answer({ body: urlset(...on('/c')), truncated: true });
    await expect(selectPages(options([], {}), { get })).rejects.toThrow(`the sitemap ${MAP} is larger than 5 MB`);
  });

  it('keeps every page that the caller configures, whatever its address', async () => {
    const paths = on('/delete-account', '/login', '/docs/authorization', '/x?client_id=1');
    expect(await selectPages(options([], {}), stub({ [MAP]: urlset(...paths) }))).toEqual({ pages: paths, dropped: 0 });
    expect(await chosen(options(paths), stub({}))).toEqual(paths);
  });

  it('cuts the pages to maxPages, and counts those it leaves out', async () => {
    const fetcher = stub({ [MAP]: urlset(...on('/c', '/d', '/e')) });
    expect(await selectPages(options(on('/a', '/b'), {}, 3), fetcher)).toEqual({ pages: on('/a', '/b', '/c'), dropped: 2 });
    // a repeat is not a page that was left out
    expect(await selectPages(options(on('/a', '/b', '/a'), null, 1), stub({}))).toEqual({ pages: on('/a'), dropped: 1 });
    expect(await selectPages(options(on('/a', '/b'), null, 2), stub({}))).toEqual({ pages: on('/a', '/b'), dropped: 0 });
  });

  it('decodes the XML of a location', async () => {
    const xml = urlset(
      '\n  https://a.test/?a=1&amp;b=&#50;&#x26;c=&apos;&quot;&lt;&gt;\n  ',
      '<![CDATA[https://a.test/?x=1&amp;[y]]]>',
      'https://a.test/&nbsp;&#99999999;',
    );
    expect(await fromMap(xml)).toEqual([
      new URL('https://a.test/?a=1&b=2&c=\'"<>').href,
      new URL('https://a.test/?x=1&amp;[y]').href,
      new URL('https://a.test/&nbsp;&#99999999;').href,
    ]);
  });

  it('reads neither a comment nor the location of an image', async () => {
    const xml = `<urlset><!-- <loc>https://a.test/old</loc> -->
      <url><loc >https://a.test/a</loc ><image:image><image:loc>https://a.test/i.png</image:loc></image:image></url>
      <!-- <loc>https://a.test/unclosed</loc></urlset>`;
    expect(await fromMap(xml)).toEqual(on('/a'));
  });

  it('drops an entry that is not a page of the site', async () => {
    const xml = urlset(
      'https://b.test/x', 'http://a.test/x', '/relative', 'mailto:x@a.test',
      'https://user:secret@a.test/x', 'https://A.test/kept',
    );
    expect(await fromMap(xml)).toEqual(on('/kept'));
  });

  it.each<[string, Partial<SitemapSource>, string[]]>([
    ['any include', { include: ['/blog/**', '/pricing'] }, ['/blog/a', '/blog/b', '/pricing']],
    ['no exclude', { exclude: ['/blog/**', '/about'] }, ['/pricing']],
    ['an include and no exclude', { include: ['/blog/**'], exclude: ['/b$/'] }, ['/blog/a']],
  ])('keeps a path that matches %s', async (_name, filters, expected) => {
    const xml = urlset(...on('/blog/a', '/blog/b', '/pricing', '/about'));
    expect(await fromMap(xml, filters)).toEqual(on(...expected));
  });

  it('matches the patterns against the path alone', async () => {
    const xml = urlset(...on('/a?draft=1'));
    expect(await fromMap(xml, { include: ['/a'] })).toEqual(on('/a?draft=1'));
  });

  describe('sample', () => {
    const paths = ['/docs/c', '/blog/b', '/docs/a', '/', '/blog/a', '/docs/b', '/blog/a'];

    it('takes from each first segment in turn, sorted', async () => {
      expect(await fromMap(urlset(...on(...paths)), { sample: 4 }))
        .toEqual(on('/', '/blog/a', '/docs/a', '/blog/b'));
    });

    it('gives the same pages whatever the order of the sitemap', async () => {
      expect(await fromMap(urlset(...on(...paths.toReversed())), { sample: 4 }))
        .toEqual(on('/', '/blog/a', '/docs/a', '/blog/b'));
    });

    it('gives every page once when there are too few', async () => {
      expect(await fromMap(urlset(...on(...paths)), { sample: 50 }))
        .toEqual(on('/', '/blog/a', '/docs/a', '/blog/b', '/docs/b', '/docs/c'));
    });

    it('samples what the filters keep, and not the list', async () => {
      const fetcher = stub({ [MAP]: urlset(...on(...paths)) });
      expect(await chosen(options(on('/x', '/y'), { include: ['/docs/*'], sample: 1 }), fetcher))
        .toEqual(on('/x', '/y', '/docs/a'));
    });
  });

  describe('a sitemap index', () => {
    it('is followed, to any origin, and fetches each sitemap once', async () => {
      const one = 'https://a.test/one.xml';
      const two = 'https://cdn.test/two.xml';
      const fetcher = stub({
        [MAP]: index(one, two, one, MAP, 'ftp://a.test/s', 'https://u:p@a.test/s', 'nonsense'),
        [one]: urlset(...on('/1')),
        [two]: urlset(...on('/2'), 'https://cdn.test/no'),
      });
      expect(await chosen(options([], {}), fetcher)).toEqual(on('/1', '/2'));
      expect(fetcher.asked).toEqual([MAP, one, two]);
    });

    it('is followed to a depth of 2 and no further', async () => {
      const fetcher = stub({
        [MAP]: index('https://a.test/1.xml'),
        'https://a.test/1.xml': index('https://a.test/2.xml'),
        'https://a.test/2.xml': index('https://a.test/3.xml'),
      });
      await expect(selectPages(options([], {}), fetcher))
        .rejects.toThrow(new Error('the sitemap https://a.test/2.xml is nested too deeply'));
      expect(fetcher.asked).toEqual([MAP, 'https://a.test/1.xml', 'https://a.test/2.xml']);
    });

    it('takes the pages at depth 2', async () => {
      const fetcher = stub({
        [MAP]: index('https://a.test/1.xml'),
        'https://a.test/1.xml': index('https://a.test/2.xml'),
        'https://a.test/2.xml': urlset(...on('/deep')),
      });
      expect(await chosen(options([], {}), fetcher)).toEqual(on('/deep'));
    });

    it('may hold a sitemap with no pages', async () => {
      const fetcher = stub({
        [MAP]: index('https://a.test/1.xml', 'https://a.test/2.xml'),
        'https://a.test/1.xml': urlset(),
        'https://a.test/2.xml': urlset(...on('/a')),
      });
      expect(await chosen(options([], {}), fetcher)).toEqual(on('/a'));
    });
  });

  describe('a sitemap index with many sitemaps', () => {
    const children = (count: number): string[] =>
      Array.from({ length: count }, (_, at) => `https://a.test/${at}.xml`);
    const bodies = (count: number): Record<string, string> => ({
      [MAP]: index(...children(count)),
      ...Object.fromEntries(children(count).map((url, at) => [url, urlset(...on(`/${at}`))])),
    });

    it('reads 50 of them', async () => {
      expect(await chosen(options([], {}), stub(bodies(50)))).toHaveLength(50);
    });

    it('refuses a 51st, counted over every index', async () => {
      const nested = 'https://a.test/nested.xml';
      const fetcher = stub({
        ...bodies(50),
        [MAP]: index(nested, ...children(50)),
        [nested]: index(),
      });
      await expect(selectPages(options(on('/a'), {}), fetcher))
        .rejects.toThrow(new Error(`the sitemap ${MAP} names more than 50 sitemaps`));
      expect(fetcher.asked).toHaveLength(51);
    });
  });

  describe('a sitemap that selects nothing', () => {
    it.each<[string, string, Partial<SitemapSource>, string]>([
      ['has pages of other origins alone', urlset('https://www.a.test/x', 'http://a.test/x'), {},
        `the sitemap ${MAP} lists no page on ${SITE}`],
      ['has no page that the filters keep', urlset(...on('/x')), { include: ['/y'] },
        `no page of the sitemap ${MAP} matches the filters`],
    ])('%s: throws without a list, and keeps to the list with one', async (_name, xml, filters, message) => {
      await expect(fromMap(xml, filters)).rejects.toThrow(new Error(message));
      expect(await chosen(options(on('/a'), filters), stub({ [MAP]: xml }))).toEqual(on('/a'));
    });
  });

  describe('a sitemap that cannot be used', () => {
    const child = 'https://a.test/child.xml';

    it.each<[string, string, Record<string, string>, string]>([
      ['is gzipped', `${MAP}.gz`, {}, `the sitemap ${MAP}.gz is gzipped, which is not supported`],
      ['is gzipped, with a query', `${MAP}.GZ?v=1`, {}, `the sitemap ${MAP}.GZ?v=1 is gzipped, which is not supported`],
      ['is missing', MAP, {}, `the sitemap ${MAP} answered 404`],
      ['lists no pages', MAP, { [MAP]: urlset() }, `the sitemap ${MAP} lists no pages`],
      ['is not XML', MAP, { [MAP]: '<html>no</html>' }, `the sitemap ${MAP} lists no pages`],
      ['names a gzipped one', MAP, { [MAP]: index(`${child}.gz`) }, `the sitemap ${child}.gz is gzipped, which is not supported`],
      ['names a missing one', MAP, { [MAP]: index(child) }, `the sitemap ${child} answered 404`],
    ])('%s', async (_name, url, bodies, message) => {
      await expect(selectPages(options(on('/a'), { url }), stub(bodies))).rejects.toThrow(new Error(message));
    });
  });
});

describe('an index of sitemaps with any words in their names', () => {
  const names = on('/book-sitemap.xml', '/download-sitemap.xml', '/address-sitemap.xml', '/sitemaps/orders.xml', '/downloads/sitemap.xml', '/orders/pages.txt');

  it.each(names)('is read whole: %s', async (name) => {
    expect(await selectPages(options([], {}), stub({ [MAP]: index(name), [name]: urlset(...on('/x')) }))).toEqual({ pages: on('/x'), dropped: 0 });
  });

  it('goes on without one that is not asked, and says why', async () => {
    const away = 'https://cdn.test/orders.xml';
    const held = [`${away} was not asked: its address holds "order", and asking it could change something`];
    const bodies = { [MAP]: index(away, names[0]!), [names[0]!]: urlset(...on('/x')) };
    const fetcher = stub(bodies);
    expect(await selectPages(options([], {}), fetcher)).toEqual({ pages: on('/x'), dropped: 0, held });
    expect(fetcher.asked).toEqual([MAP, names[0]]);
    // a list is another source of pages, and without one there is nothing to scan
    const alone = { [MAP]: index(away) };
    expect(await selectPages(options(on('/a'), {}), stub(alone))).toEqual({ pages: on('/a'), dropped: 0, held });
    await expect(selectPages(options([], {}), stub(alone))).rejects.toThrow(new Error(held[0]));
    await expect(sitemapPages([MAP], { get: async (url) => { if (url !== MAP) throw new NotReadError('held'); return stub(alone).get(url); } })).rejects.toThrow('held');
  });
});

describe('sitemapPages', () => {
  const two = 'https://a.test/two.xml';
  const child = 'https://a.test/child.xml';

  it('reads each of several sitemaps, and a child that two of them name once', async () => {
    const fetcher = stub({ [MAP]: index(child), [two]: index(child, MAP), [child]: urlset(...on('/c')) });
    await expect(sitemapPages([MAP, two, MAP], fetcher)).resolves.toEqual(on('/c'));
    expect(fetcher.asked).toEqual([MAP, child, two]);
  });

  it('does not read a root again that an earlier one names', async () => {
    const fetcher = stub({ [MAP]: index(two), [two]: urlset(...on('/c')) });
    await expect(sitemapPages([MAP, two], fetcher)).resolves.toEqual(on('/c'));
    expect(fetcher.asked).toEqual([MAP, two]);
  });

  it('follows 50 child sitemaps for all roots together', async () => {
    const children = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => `https://a.test/${from + i}.xml`);
    const bodies = (rest: number) => ({
      [MAP]: index(...children(0, 25)), [two]: index(...children(25, rest)),
      ...Object.fromEntries(children(0, 51).map((url) => [url, urlset(...on('/c'))])),
    });
    await expect(sitemapPages([MAP, two], stub(bodies(25)))).resolves.toHaveLength(50);
    await expect(sitemapPages([MAP, two], stub(bodies(26))))
      .rejects.toThrow(`the sitemap ${two} names more than 50 sitemaps`);
  });
});
