import { describe, expect, it, vi } from 'vitest';
import { applyAcceptList, problemMessages } from '../../src/accept.ts';
import { rollcallAdapter } from '../../src/adapters/rollcall.ts';
import { consolidate } from '../../src/consolidate.ts';
import type { OwnOptions } from '../../src/own/config.ts';
import { visibleText, type Check, type Finding, type Page, type SiteContext } from '../../src/own/check.ts';
import type { Catalog, CatalogRule, Deps, ScanInput, ScannerRun, Scope } from '../../src/types.ts';
import { SOURCES } from '../stubs.ts';

const SITE = 'https://a.test/';
const at = (path: string): string => `https://a.test${path}`;

function rule(id: string, judges: Scope): CatalogRule {
  return {
    id, title: id, description: id, category: 'c', job: 'job', severity: 'medium', scope: judges,
    references: [], profiles: ['base'], reach: 'local', judges, checks: {},
  };
}
const CATALOG: Catalog = {
  version: 2,
  categories: ['c'],
  jobs: [{ id: 'job', title: 'Job' }],
  sources: SOURCES,
  rules: [rule('page-title', 'page'), rule('site-file', 'site'), rule('unbuilt', 'site')],
};

interface Answer { body?: string; type?: string | null; status?: number; to?: string }

// answers from `site`; an Error there is a failed request, and any other URL a 404
function deps(site: Record<string, Answer | Error>) {
  const asked: string[] = [];
  const agents = new Set<string | null>();
  const fetch = (async (url: string, init: RequestInit) => {
    asked.push(url);
    agents.add(new Headers(init.headers).get('user-agent'));
    const answer = site[url] ?? { status: 404, type: 'text/plain' };
    if (answer instanceof Error) throw answer;
    if (answer.to !== undefined) return new Response(null, { status: 302, headers: { location: answer.to } });
    const type = answer.type === undefined ? 'text/html; charset=utf-8' : answer.type;
    // a stream, so that no content type is added where there is to be none
    const response = new Response(new Blob([answer.body ?? '']).stream(), { status: answer.status ?? 200 });
    if (type !== null) response.headers.set('content-type', type);
    return response;
  }) as typeof globalThis.fetch;
  const stubbed: Deps = { fetch, sleep: async () => {}, log: () => {}, startTimer: () => () => {}, lookup: async () => [], idle: () => 0, resolve: async () => ['93.184.216.34'] };
  return { asked, agents, deps: stubbed };
}

function input(list: string[] = [], over: Partial<OwnOptions> = {}): ScanInput {
  return {
    urls: [SITE],
    afdocsConfig: null,
    own: {
      site: SITE, profiles: 'all', dns: [], exclude: [], addons: {}, maxPages: 100, local: false,
      pages: { list, sitemap: null }, ...over,
    },
  };
}

type PageRun = (page: Page, ctx: SiteContext) => Promise<Finding>;
const titled: PageRun = async (page) => {
  const title = page.html!.querySelector('title');
  if (title === null) return { status: 'fail', message: `no title at ${page.url}` };
  const text = visibleText(title);
  return text === 'T' ? { status: 'pass', message: 'titled' } : { status: 'warn', message: `title ${text}` };
};
const found: Check & { judges: 'site' } = {
  rule: 'site-file',
  judges: 'site',
  run: async ({ site, fetcher, pages }) => {
    const { status } = await fetcher.get(`${site}file.txt`);
    return { status: status === 200 ? 'pass' : 'fail', message: `${status} for ${pages.length}` };
  },
};
const checks = (page: PageRun = titled, site = found.run): Map<string, Check> => new Map<string, Check>([
  ['page-title', { rule: 'page-title', judges: 'page', run: page }],
  ['site-file', { ...found, run: site }],
]);

async function scan(
  site: Record<string, Answer | Error>, list: string[] = [], map = checks(),
): Promise<Extract<ScannerRun, { available: true }>> {
  const run = await rollcallAdapter(map, CATALOG, '1.2.3').run(input(list), deps(site).deps);
  if (!run.available) throw new Error(run.reason);
  return run;
}

describe('rollcallAdapter', () => {
  const html = (body: string): Answer => ({ body });
  const titledPage = html('<title>T</title>');

  it('is the local scanner with no detail', () => {
    const adapter = rollcallAdapter(new Map(), CATALOG, '1.2.3');
    expect([adapter.id, adapter.sendsUrlsTo, adapter.detail({}, SITE)]).toEqual(['rollcall', null, []]);
  });

  it('goes on without a sitemap that is not asked, and says so in the log', async () => {
    const index = (...urls: string[]) => ({ body: `<sitemapindex>${urls.map((url) => `<loc>${url}</loc>`).join('')}</sitemapindex>` });
    const given = deps({
      [SITE]: titledPage, [at('/sitemap.xml')]: index('https://b.test/orders.xml', at('/book-sitemap.xml')),
      [at('/book-sitemap.xml')]: { body: `<urlset><loc>${SITE}</loc></urlset>` },
    });
    const lines: string[] = [];
    given.deps.log = (line) => lines.push(line);
    const sitemap = { url: at('/sitemap.xml'), include: [], exclude: [], sample: null };
    const run = await rollcallAdapter(checks(), CATALOG, '1.2.3').run(input([], { pages: { list: [], sitemap } }), given.deps);
    expect(run).toMatchObject({ available: true, scopeCount: 1 });
    expect(lines).toEqual(['rollcall: a sitemap was left out: https://b.test/orders.xml was not asked: its address holds "order", and asking it could change something']);
    expect(given.asked).not.toContain('https://b.test/orders.xml');
  });

  it('gives a check the rules of the run, without those that are excluded', async () => {
    const site = vi.fn(async (_ctx: SiteContext): Promise<Finding> => ({ status: 'pass', message: '' }));
    const rules = async (exclude: OwnOptions['exclude']) => {
      await rollcallAdapter(checks(titled, site), CATALOG, '1.2.3').run(input([SITE], { exclude }), deps({ [SITE]: titledPage }).deps);
      return [...site.mock.lastCall![0].rules];
    };
    await expect(rules([])).resolves.toEqual(['page-title', 'site-file']);
    await expect(rules([{ rule: 'page-title', reason: 'x' }])).resolves.toEqual(['site-file']);
  });

  it('gives a check the hosts of the options, the DNS lookup and the version of the tool', async () => {
    const given = deps({ [SITE]: titledPage }).deps;
    const site = vi.fn(async (_ctx: SiteContext): Promise<Finding> => ({ status: 'pass', message: '' }));
    await rollcallAdapter(checks(titled, site), CATALOG, '1.2.3').run(input([SITE], { dns: ['b.test'] }), given);
    expect(site.mock.calls[0]![0]).toMatchObject({ dns: ['b.test'], lookup: given.lookup, version: '1.2.3' });
  });

  it('gives an error for a page that redirects to a private address', async () => {
    const judgeUnread = vi.fn(async (): Promise<Finding> => ({ status: 'fail', message: 'a login' }));
    const map = new Map<string, Check>([['page-title', { rule: 'page-title', judges: 'page', run: titled, judgeUnread }]]);
    const run = await scan({ [at('/a')]: { to: 'http://10.0.0.1/' }, 'http://10.0.0.1/': titledPage }, [at('/a')], map);
    expect(run.checks).toMatchObject([{ status: 'error', message: 'a private or local address is not asked' }]);
    expect(judgeUnread).not.toHaveBeenCalled();
  });

  it('reads a sitemap on a local host that the caller names, for a public site', async () => {
    const map = 'http://localhost:3000/sitemap.xml';
    const { asked, deps: given } = deps({ [map]: { body: `<urlset><loc>${at('/a')}</loc></urlset>` }, [at('/a')]: titledPage });
    const pages = { list: [], sitemap: { url: map, include: [], exclude: [], sample: null } };
    await rollcallAdapter(checks(), CATALOG, '1.2.3').run(input([], { pages }), given);
    expect(asked).toEqual(expect.arrayContaining([map, at('/a')]));
  });

  it('gives one result for each check, a page check the worst of its pages', async () => {
    const run = await scan(
      { [at('/a')]: titledPage, [at('/b')]: html('<p>no'), [at('/c')]: html(''), [at('/file.txt')]: {} },
      [at('/a'), at('/b'), at('/c')],
    );
    expect(run).toMatchObject({ scanner: 'rollcall', scope: 'page-list', scopeCount: 3, headline: null });
    expect(run.checks).toEqual([
      {
        scanner: 'rollcall', checkId: 'page-title', status: 'fail', message: `no title at ${at('/b')}`,
        link: null,
        pages: [
          { url: at('/a'), status: 'pass' }, { url: at('/b'), status: 'fail' }, { url: at('/c'), status: 'fail' },
        ],
        messages: [`no title at ${at('/b')}`, `no title at ${at('/c')}`],
      },
      { scanner: 'rollcall', checkId: 'site-file', status: 'pass', message: '200 for 3', link: null, pages: [] },
    ]);
    expect(JSON.parse(JSON.stringify(run.raw))).toEqual(run.raw);
    expect(run.raw).toMatchObject({
      pages: [at('/a'), at('/b'), at('/c')],
      selection: { run: ['page-title', 'site-file'], notChecked: [{ rule: 'unbuilt', why: 'no-check' }], leftOut: 0 },
    });
  });

  it('lists each distinct message of the pages that fail or warn, and no other', async () => {
    const run = await scan({
      [at('/a')]: titledPage, [at('/b')]: html('<title>X</title>'), [at('/c')]: html('<title>X</title>'),
      [at('/d')]: html(''),
    }, [at('/a'), at('/b'), at('/c'), at('/d'), at('/gone')]);
    expect(run.checks[0]!.messages).toEqual(['title X', `no title at ${at('/d')}`]);
    expect(run.checks[1]).not.toHaveProperty('messages');
  });

  // the first page's failure is accepted, and a second page fails otherwise
  it('breaks a pin when another page fails for a reason that is not pinned', async () => {
    const pages = [at('/a'), at('/b')];
    const accept = async (second: Answer) => {
      const run = await scan({ [at('/a')]: html(''), [at('/b')]: second }, pages);
      const report = consolidate({
        catalog: CATALOG, runs: [run], urls: [SITE], tool: { name: 't', version: '0' }, now: new Date(0),
      });
      const pin = { rollcall: [`no title at ${at('/a')}`] };
      return applyAcceptList(report, [{ rule: 'page-title', reason: 'x', pin }], problemMessages(CATALOG, [run]));
    };
    expect((await accept(titledPage)).tally.accepted).toBe(1);
    const broken = await accept(html('<title>X</title>'));
    expect(broken.tally.accepted).toBe(0);
    expect(broken.acceptList!.unmatchedPins).toMatchObject([{ rule: 'page-title', scanner: 'rollcall', current: 'title X' }]);
  });

  it('asks as the tool, and for each page once', async () => {
    const stub = deps({ [SITE]: titledPage });
    const twice = checks(titled, async ({ site, fetcher }) => {
      await fetcher.get(site);
      return { status: 'pass', message: '' };
    });
    await rollcallAdapter(twice, CATALOG, '1.2.3').run(input(), stub.deps);
    expect(stub.asked).toEqual([SITE]);
    expect([...stub.agents]).toEqual(['agentic-rollcall/1.2.3 (+https://agentic-rollcall.andrewconnell.com/)']);
  });

  it('parses each page once for all the page checks', async () => {
    const seen: Array<Page['html']> = [];
    const keep: PageRun = async (page) => {
      seen.push(page.html);
      return { status: 'pass', message: '' };
    };
    const map = checks(keep);
    map.set('unbuilt', { rule: 'unbuilt', judges: 'page', run: keep });
    await scan({ [SITE]: titledPage }, [], map);
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
  });

  describe('with many pages', () => {
    const paths = Array.from({ length: 40 }, (_, index) => at(`/p${index}`));
    const many = Object.fromEntries(paths.map((url) => [url, titledPage]));

    it('judges a page before it fetches those well after it, and holds few trees', async () => {
      const events: string[] = [];
      const stub = deps(many);
      const fetch = stub.deps.fetch;
      stub.deps.fetch = (async (url: string, init: RequestInit) => {
        events.push(`fetch ${url}`);
        return fetch(url, init);
      }) as typeof fetch;
      const map = checks(async ({ url }) => {
        events.push(`judged ${url}`);
        return { status: 'pass', message: '' };
      });
      const run = await rollcallAdapter(map, CATALOG, '1.2.3').run(input(paths), stub.deps);

      paths.slice(0, -8).forEach((url, index) => {
        expect(events.indexOf(`judged ${url}`)).toBeGreaterThan(-1);
        expect(events.indexOf(`judged ${url}`)).toBeLessThan(events.indexOf(`fetch ${paths[index + 8]!}`));
      });
      // in the order asked for, whatever order they were judged in
      expect(run).toMatchObject({ checks: [{ pages: paths.map((url) => ({ url })) }, {}] });
    });

    it('answers the site checks while pages are being judged', async () => {
      let judged = 0;
      let judgedBefore = -1;
      const stub = deps({ ...many, [at('/file.txt')]: {} });
      const fetch = stub.deps.fetch;
      stub.deps.fetch = (async (url: string, init: RequestInit) => {
        // the server's answer comes through the event loop
        if (url === at('/file.txt')) await new Promise((resolve) => { setImmediate(resolve); });
        return fetch(url, init);
      }) as typeof fetch;
      const map = checks(async () => {
        judged += 1;
        return { status: 'pass', message: '' };
      }, async (context) => {
        const finding = await found.run(context);
        judgedBefore = judged;
        return finding;
      });
      const run = await rollcallAdapter(map, CATALOG, '1.2.3').run(input(paths), stub.deps);

      expect(run).toMatchObject({ checks: [{ status: 'pass' }, { status: 'pass' }] });
      expect(judged).toBe(40);
      expect(judgedBefore).toBeGreaterThan(-1);
      expect(judgedBefore).toBeLessThan(20);
    });

    it('lets other work run between pages', async () => {
      let ticks = 0;
      let running = true;
      const tick = (): void => {
        ticks += 1;
        if (running) setImmediate(tick);
      };
      setImmediate(tick);
      // every response is there already, so only the scanner itself can give way
      const seen: number[] = [];
      const map = checks(async () => {
        seen.push(ticks);
        return { status: 'pass', message: '' };
      });
      await rollcallAdapter(map, CATALOG, '1.2.3').run(input(paths), deps(many).deps);
      running = false;
      expect(new Set(seen).size).toBeGreaterThanOrEqual(paths.length / 4);
    });
  });

  it('fetches no page when no check judges one', async () => {
    const stub = deps({});
    const run = await rollcallAdapter(new Map(), CATALOG, '1.2.3').run(input(), stub.deps);
    expect(stub.asked).toEqual([]);
    expect(run).toMatchObject({ checks: [], scopeCount: 1 });
  });

  it.each([
    ['a PDF', { type: 'Application/PDF; q=1' }, 'skip', 'not an HTML page (application/pdf)'],
    ['no content type', { type: null }, 'skip', 'not an HTML page (no content type)'],
    ['a redirect to another origin', { to: 'https://login.test/in' }, 'skip', 'redirects to https://login.test'],
    ['a page over 5 MB', { body: 'a'.repeat(5 * 1024 * 1024 + 1) }, 'error', 'the page is larger than 5 MB'],
  ])('does not judge %s', async (_name, answer: Answer, status, message) => {
    const run = vi.fn(titled);
    const result = await scan({ [at('/x')]: answer }, [at('/x')], checks(run));
    expect(result.checks[0]).toMatchObject({ status, message });
    expect(result.checks[0]!.pages).toEqual([{ url: at('/x'), status, ...(status === 'error' && { reason: message }) }]);
    expect(result.checks[0]).not.toHaveProperty('messages');
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    [404, 'text/html'],
    [500, 'text/html'],
    [400, 'text/plain'],
  ])('gives error for a page that answered %i (%s)', async (status, type) => {
    const run = vi.fn(titled);
    const result = await scan({ [at('/x')]: { status, type, body: '<title>T</title>' } }, [at('/x')], checks(run));
    const message = `the page answered ${status}`;
    expect(result.checks[0]).toMatchObject({ status: 'error', message, pages: [{ url: at('/x'), status: 'error', reason: message }] });
    expect(run).not.toHaveBeenCalled();
  });

  describe('with a check that judges a response that is no page', () => {
    type Unread = NonNullable<Extract<Check, { judges: 'page' }>['judgeUnread']>;
    // `unbuilt` judges such a response, `page-title` does not
    const withUnread = (judgeUnread: Unread, run: PageRun = titled): Map<string, Check> =>
      checks().set('unbuilt', { rule: 'unbuilt', judges: 'page', run, judgeUnread });
    const of = (run: Extract<ScannerRun, { available: true }>, id: string) =>
      run.checks.find(({ checkId }) => checkId === id)!;
    const X = at('/x');

    const unread: Array<[string, Answer, Finding]> = [
      ['a 401 page', { status: 401 }, { status: 'error', message: 'the page answered 401' }],
      ['a redirect to another origin', { to: 'https://login.test/in' },
        { status: 'skip', message: 'redirects to https://login.test' }],
      ['a PDF', { type: 'application/pdf' }, { status: 'skip', message: 'not an HTML page (application/pdf)' }],
      ['a page over 5 MB', { body: 'a'.repeat(5 * 1024 * 1024 + 1) },
        { status: 'error', message: 'the page is larger than 5 MB' }],
    ];

    it.each(unread)('asks it about %s, and no other check', async (_name, answer, old) => {
      const run = vi.fn(titled);
      const judgeUnread = vi.fn<Unread>(async ({ url }) => ({ status: 'fail', message: `unread ${url}` }));
      const site = { [X]: answer, 'https://login.test/in': {} };
      const result = await scan(site, [X], withUnread(judgeUnread, run));
      expect(of(result, 'unbuilt')).toMatchObject({
        status: 'fail', message: `unread ${X}`, pages: [{ url: X, status: 'fail' }], messages: [`unread ${X}`],
      });
      expect(of(result, 'page-title')).toMatchObject(old);
      expect(judgeUnread).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ url: X }), expect.objectContaining({ site: SITE, pages: [X] }),
      );
      expect(run).not.toHaveBeenCalled();
      // no page was read, whatever the check made of it
      expect(result.raw).toMatchObject({ unjudged: { url: X, reason: old.message } });
    });

    it.each(unread)('keeps the finding on %s when it answers null', async (_name, answer, old) => {
      const result = await scan({ [X]: answer }, [X], withUnread(async () => null));
      expect(of(result, 'unbuilt')).toMatchObject(old);
    });

    it('gives error when it throws', async () => {
      const result = await scan({ [X]: { status: 401 } }, [X], withUnread(async () => { throw new Error('broke'); }));
      expect(of(result, 'unbuilt')).toMatchObject({
        status: 'error', message: 'broke', pages: [{ url: X, status: 'error', reason: 'broke' }],
      });
    });

    it.each([
      ['status 429', { status: 429 }, 'error', 'the page answered 429'],
      ['status 503', { status: 503 }, 'error', 'the page answered 503'],
      ['a rejected request', new Error('reset'), 'error', 'reset'],
      ['status 503 of another origin', { to: 'https://login.test/in' }, 'skip', 'redirects to https://login.test'],
    ])('does not ask it about %s', async (_name, answer, status, message) => {
      const judgeUnread = vi.fn<Unread>();
      const site = { [X]: answer, 'https://login.test/in': { status: 503 } };
      const result = await scan(site, [X], withUnread(judgeUnread));
      expect(of(result, 'unbuilt')).toMatchObject({ status, message });
      expect(judgeUnread).not.toHaveBeenCalled();
    });

    it('does not ask it about a page that can be read', async () => {
      const judgeUnread = vi.fn<Unread>();
      const result = await scan({ [X]: titledPage }, [X], withUnread(judgeUnread));
      expect(of(result, 'unbuilt')).toMatchObject({ status: 'pass', message: 'titled' });
      expect(judgeUnread).not.toHaveBeenCalled();
    });
  });

  it('judges a page that redirects on its own origin, under the URL asked for', async () => {
    const run = await scan({ [at('/x')]: { to: '/y' }, [at('/y')]: html('<title>Y</title>') }, [at('/x')]);
    expect(run.checks[0]).toMatchObject({ message: 'title Y', pages: [{ url: at('/x'), status: 'warn' }] });
  });

  it.each([
    [new TypeError('fetch failed', { cause: new Error('no such host') }), 'fetch failed: no such host'],
    [new Error('reset'), 'reset'],
  ])('gives error for a page that cannot be fetched: %s', async (thrown, message) => {
    const run = await scan({ [at('/x')]: thrown, [at('/ok')]: titledPage }, [at('/x'), at('/ok')]);
    expect(run.checks[0]).toMatchObject({
      status: 'pass', message: 'titled',
      pages: [{ url: at('/x'), status: 'error', reason: message }, { url: at('/ok'), status: 'pass' }],
    });
    const alone = await scan({ [at('/x')]: thrown }, [at('/x')]);
    expect(alone.checks[0]).toMatchObject({ status: 'error', message });
  });

  it('says why no page was judged, by the first one', async () => {
    const away = { to: 'https://www.a.test/' };
    const none = await scan({ [at('/a')]: away }, [at('/a'), at('/gone')]);
    expect(none.raw).toMatchObject({ unjudged: { url: at('/a'), reason: 'redirects to https://www.a.test' } });
    const some = await scan({ [at('/a')]: away, [at('/b')]: titledPage }, [at('/a'), at('/b')]);
    expect(some.raw).not.toHaveProperty('unjudged');
    // nor is it said of a page whose checks all broke, or where no check judges a page
    const broke = await scan({ [SITE]: titledPage }, [], checks(async () => { throw new Error('broke'); }));
    expect(broke.raw).not.toHaveProperty('unjudged');
    expect((await scan({ [SITE]: away }, [], new Map())).raw).not.toHaveProperty('unjudged');
  });

  it('records a check that throws, and runs the others', async () => {
    const run = await scan({ [SITE]: titledPage }, [], checks(
      async () => { throw new Error('broke'); },
      async () => { throw 'a string'; },
    ));
    expect(run.checks).toMatchObject([
      { checkId: 'page-title', status: 'error', message: 'broke', pages: [{ url: SITE, status: 'error', reason: 'broke' }] },
      { checkId: 'site-file', status: 'error', message: 'a string' },
    ]);
  });

  const fromMap = input([], { pages: { list: [], sitemap: { url: at('/sitemap.xml'), include: [], exclude: [], sample: null } } });

  it.each([
    [{ status: 500 }, `the sitemap ${at('/sitemap.xml')} answered 500`],
    [new TypeError('fetch failed', { cause: new Error('refused') }), 'fetch failed: refused'],
    [{ body: ' '.repeat(5 * 1024 * 1024 + 1) }, `the sitemap ${at('/sitemap.xml')} is larger than 5 MB`],
  ])('rejects when the pages cannot be chosen (%#)', async (answer, reason) => {
    const adapter = rollcallAdapter(checks(), CATALOG, '1.2.3');
    await expect(adapter.run(fromMap, deps({ [at('/sitemap.xml')]: answer }).deps)).rejects.toThrow(reason);
  });

  it('rejects when it is run without its options', async () => {
    const adapter = rollcallAdapter(checks(), CATALOG, '1.2.3');
    await expect(adapter.run({ urls: [SITE], afdocsConfig: null, own: null }, deps({}).deps))
      .rejects.toThrow('without its options');
  });
});
