import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AcceptEntry } from '../src/accept.ts';
import { ADDONS } from '../src/addons/index.ts';
import { isitagentready } from '../src/adapters/isitagentready.ts';
import { loadCatalog } from '../src/catalog.ts';
import { loadFixes } from '../src/fixes.ts';
import { consolidate } from '../src/consolidate.ts';
import type { Options } from '../src/inputs.ts';
import type { OwnOptions } from '../src/own/config.ts';
import { MIXED_NOTE } from '../src/render/own.ts';
import { finish, liveEnv, run, TOOL } from '../src/run.ts';
import { renderBadge } from '../src/render/badge.ts';
import { renderJson } from '../src/render/json.ts';
import { renderHtml } from '../src/render/html.ts';
import { fixPrompts, renderFixPrompts } from '../src/render/prompts.ts';
import { renderBrief, renderFailingPages, renderScorecard } from '../src/render/scorecard.ts';
import type { Detail, ExternalScannerId, ScannerId, ScannerRun } from '../src/types.ts';
import { available, availableRun, checkResult, stub, stubEnv, stubs, tracked } from './stubs.ts';

const OPTIONS: Options = {
  urls: ['https://a.test/', 'https://a.test/b'],
  scanners: ['isitagentready', 'isagentready', 'afdocs'],
  failOn: 'none',
  outputDir: 'out',
  afdocsConfig: null,
  acceptList: null,
  own: null,
};

describe('run', () => {
  it('calls only the selected adapters', async () => {
    const { adapters, called } = tracked();

    const { report } = await run({ ...OPTIONS, scanners: ['afdocs'] }, stubEnv({ adapters }));

    expect(called).toEqual(['afdocs']);
    expect(report.scanners.map((s) => s.scanner)).toEqual(['afdocs']);
  });

  it('starts every adapter before any of them resolves', async () => {
    const started: ScannerId[] = [];
    const finish: Array<() => void> = [];
    const held = (id: ScannerId) => stub(id, (input) => new Promise<ScannerRun>((resolve) => {
      expect(input).toEqual({ urls: OPTIONS.urls, afdocsConfig: null, own: null });
      started.push(id);
      finish.push(() => resolve(available(id)));
    }));
    const adapters = stubs({
      isitagentready: held('isitagentready'),
      isagentready: held('isagentready'),
      afdocs: held('afdocs'),
    });

    const done = run(OPTIONS, stubEnv({ adapters }));
    expect(started).toEqual(OPTIONS.scanners);
    for (const resolve of finish) resolve();

    expect((await done).report.scanners.every((s) => s.available)).toBe(true);
  });

  it('says where the URLs are sent before any scan starts', async () => {
    const lines: string[] = [];
    const adapters = stubs({
      isitagentready: stub('isitagentready', async () => {
        lines.push('ran');
        return available('isitagentready');
      }),
    });

    await run(OPTIONS, stubEnv({ adapters }, (line) => lines.push(line)));

    expect(lines).toEqual([
      'isitagentready: sending 2 URLs to isitagentready.com',
      'isagentready: sending the first URL to isagentready.com, which scans its site',
      'ran',
    ]);
  });

  it('counts one URL in the singular', async () => {
    const lines: string[] = [];
    await run(
      { ...OPTIONS, urls: ['https://a.test/'], scanners: ['isitagentready'] },
      stubEnv({}, (line) => lines.push(line)),
    );
    expect(lines).toEqual(['isitagentready: sending 1 URL to isitagentready.com']);
  });

  it.each([[new Error('boom'), 'boom'], ['plain', 'plain']])(
    'records an adapter that throws %s as unavailable',
    async (thrown, reason) => {
      const lines: string[] = [];
      const adapters = stubs({ isagentready: stub('isagentready', async () => { throw thrown; }) });

      const { report } = await run(OPTIONS, stubEnv({ adapters }, (line) => lines.push(line)));

      expect(report.scanners.map((s) => [s.available, s.reason]))
        .toEqual([[true, null], [false, reason], [true, null]]);
      expect(lines).toContain(`isagentready: scan failed: ${reason}`);
    },
  );

  it('writes the six files with what the renderers give', async () => {
    const written = new Map<string, string>();
    const env = stubEnv({ writeFile: async (path, data) => { written.set(path, data); } });

    const { report, scorecard, brief, files } = await run(OPTIONS, env);

    expect(files).toEqual({
      json: join('out', 'report.json'),
      scorecard: join('out', 'scorecard.md'),
      html: join('out', 'report.html'),
      badge: join('out', 'badge.svg'),
      failingPages: join('out', 'failing-pages.md'),
      fixPrompts: join('out', 'fix-prompts.md'),
    });
    const given = {
      catalog: loadCatalog(), fullReport: 'Full report: [report.html](report.html)',
    };
    expect(brief).toBe(renderBrief(report, given));
    const detail: Detail = {
      isitagentready: [{ kind: 'note', text: 'detail of {"from":"isitagentready"}' }],
      isagentready: [{ kind: 'note', text: 'detail of {"from":"isagentready"}' }],
      afdocs: [{ kind: 'note', text: 'detail of {"from":"afdocs"}' }],
    };
    expect(scorecard).toBe(renderScorecard(report, { ...given, detail, failingPagesCap: 10 }));
    expect(Object.fromEntries(written)).toEqual({
      [files.json]: renderJson(report),
      [files.scorecard]: scorecard,
      [files.html]: renderHtml(report, {
        detail, catalog: loadCatalog(), font: '',
        prompts: fixPrompts(report, { catalog: loadCatalog(), fixes: {} }),
      }),
      [files.badge]: renderBadge(report),
      [files.failingPages]: renderFailingPages(report),
      [files.fixPrompts]: renderFixPrompts(report, fixPrompts(report, { catalog: loadCatalog(), fixes: {} })),
    });
    expect([...written.keys()].at(-1)).toBe(files.fixPrompts);
  });

  it('writes the prompts with the entries it is given, and none into report.json', async () => {
    const written = new Map<string, string>();
    const adapters = stubs({ afdocs: stub('afdocs', async () => available('afdocs', 'fail')) });
    const env = stubEnv({ adapters, writeFile: async (path, data) => { written.set(path, data); } });
    const checkId = (available('afdocs') as { checks: Array<{ checkId: string }> }).checks[0]!.checkId;
    const ruleId = loadCatalog().rules.find((rule) => rule.checks.afdocs?.includes(checkId))!.id;

    const { files } = await run(OPTIONS, { ...env, fixes: { [ruleId]: { fix: 'Change it.', check: 'Look at it.' } } });

    expect(written.get(files.fixPrompts)).toContain('## How to fix it\n\nChange it.\n\n## Check it worked\n\nLook at it.');
    expect(written.get(files.html)).toMatch(/<pre>[^<]*## How to fix it\n\nChange it\.\n\n## Check it worked[^<]*<\/pre>/);
    expect(written.get(files.json)).not.toMatch(/agent readiness problem|Change it\./);
  });

  it.each<['none' | 'fail', 0 | 1]>([['fail', 1], ['none', 0]])(
    'with a failing rule and fail-on %s exits %s',
    async (failOn, exitCode) => {
      const adapters = stubs({ afdocs: stub('afdocs', async () => available('afdocs', 'fail')) });
      const result = await run({ ...OPTIONS, failOn }, stubEnv({ adapters }));
      expect(result.report.tally.fail).toBeGreaterThan(0);
      expect(result.exitCode).toBe(exitCode);
    },
  );

  it('tells a scanner section which URL is the primary one', async () => {
    const seen: unknown[] = [];
    const adapters = stubs({
      afdocs: { ...stub('afdocs'), detail: (...args) => { seen.push(args); return []; } },
    });
    await run(OPTIONS, stubEnv({ adapters }));
    expect(seen).toEqual([[{ from: 'afdocs' }, 'https://a.test/']]);
  });

  it('gives the goal of a failing rule, from the catalog', async () => {
    const adapters = stubs({ afdocs: stub('afdocs', async () => available('afdocs', 'fail')) });
    const { report, scorecard } = await run(OPTIONS, stubEnv({ adapters }));
    const failing = report.rows.find((row) => row.verdict === 'fail')!;
    const { description } = loadCatalog().rules.find((rule) => rule.id === failing.ruleId)!;

    expect(scorecard).toContain(`**Failing: ${failing.title}**`);
    expect(scorecard).toContain(`  - Goal: ${description}\n`);
  });

  it('does not fail when every scanner is unavailable', async () => {
    const down = (id: ScannerId) => stub(id, async () => ({ scanner: id, available: false, reason: 'down' }));
    const adapters = stubs({
      isitagentready: down('isitagentready'),
      isagentready: down('isagentready'),
      afdocs: down('afdocs'),
    });
    expect((await run({ ...OPTIONS, failOn: 'fail' }, stubEnv({ adapters }))).exitCode).toBe(0);
  });
});

describe('run: the own scanner', () => {
  const SITE = 'http://localhost:8787/';
  const CHECKING = `rollcall: checking ${SITE} from this machine; no URL is sent to a scanning service`;
  const own: OwnOptions = {
    site: SITE, profiles: 'all', dns: ['localhost'], exclude: [], addons: {}, maxPages: 200, local: true,
    pages: { list: [SITE], sitemap: null },
  };
  const options: Options = { ...OPTIONS, urls: [SITE], scanners: ['rollcall'], own };

  // test/fixtures/site, as scripts/serve-fixture-site.mts serves it
  const fixtures = (async (url: string) => {
    const { pathname } = new URL(url);
    const name = pathname === '/' ? 'index.html' : pathname.slice(1);
    const type = { html: 'text/html', txt: 'text/plain', xml: 'application/xml' }[name.split('.').at(-1)!];
    try {
      const body = await readFile(new URL(`fixtures/site/${name}`, import.meta.url), 'utf8');
      return new Response(body, { headers: { 'content-type': type! } });
    } catch {
      return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
    }
  }) as typeof fetch;

  async function scanning(
    over: Partial<Options> = {}, env: Parameters<typeof stubEnv>[0] = {}, fetcher = fixtures,
  ) {
    const lines: string[] = [];
    const written = new Map<string, string>();
    const stubbed = stubEnv(
      { writeFile: async (path, data) => { written.set(path, data); }, ...env },
      (line) => lines.push(line),
    );
    stubbed.deps.fetch = fetcher;
    return { ...await run({ ...options, ...over }, stubbed), lines, written };
  }

  it('judges the site itself, and writes the five files', async () => {
    const { report, written, files, lines, exitCode } = await scanning();

    expect([...written.keys()].sort()).toEqual(Object.values(files).sort());
    expect(written.get(files.json)).toBe(renderJson(report));
    expect(report.scanners).toMatchObject([{ scanner: 'rollcall', available: true, scopeCount: 1 }]);
    expect(report.own).toMatchObject({ mixed: false, profiles: 'all', pages: 1, excluded: [] });
    expect(report.own).not.toHaveProperty('run');
    expect(report.own).not.toHaveProperty('dropped');
    expect(report.own!.notChecked.length).toBeGreaterThan(0);
    expect(report.rows.map((row) => row.ruleId)).toContain('robots-txt');
    expect(report.rows.find((row) => row.ruleId === 'robots-txt')!.verdict).toBe('pass');
    expect(lines).toEqual([CHECKING]);
    expect(exitCode).toBe(0);
  });

  it('names the site before any request is made', async () => {
    const seen: string[] = [];
    const lines: string[] = [];
    const env = stubEnv({}, (line) => lines.push(line));
    env.deps.fetch = (async (url: string, init: RequestInit) => {
      seen.push(lines.join());
      return fixtures(url, init);
    }) as typeof fetch;
    await run(options, env);

    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen)).toEqual(new Set([CHECKING]));
  });

  it('reports a sitemap that cannot be read as unavailable, and does not fail', async () => {
    const down = (async () => new Response('', { status: 500 })) as typeof fetch;
    const sitemap = { url: `${SITE}sitemap.xml`, include: [], exclude: [], sample: null };

    const { report, exitCode, lines } = await scanning(
      { failOn: 'fail', own: { ...own, pages: { list: [], sitemap } } }, {}, down,
    );

    expect(report.scanners).toMatchObject([
      { scanner: 'rollcall', available: false, reason: `the sitemap ${SITE}sitemap.xml answered 500` },
    ]);
    expect(report.own).toMatchObject({ mixed: false, pages: 0 });
    expect(report.own!.notChecked.length).toBeGreaterThan(0);
    expect(report.rows.length).toBeGreaterThan(0);
    expect(report.rows.every((row) => row.verdict === 'skip')).toBe(true);
    expect(lines).toContain(`rollcall: scan failed: the sitemap ${SITE}sitemap.xml answered 500`);
    expect(exitCode).toBe(0);
  });

  it('records it as unavailable after 30 minutes', async () => {
    const started: number[] = [];
    let expire!: () => void;
    const adapters = stubs({ rollcall: stub('rollcall', () => new Promise<ScannerRun>(() => expire()), null) });

    const { report } = await scanning({}, {
      adapters,
      startTimer: (ms, end) => { started.push(ms); expire = end; return () => {}; },
    });

    expect(started).toEqual([30 * 60_000]);
    expect(report.scanners[0]!.reason).toBe('no result within the 30 minute limit');
    expect(report.own).toMatchObject({ pages: 0 });
  });

  it('says how many pages are past max-pages, in the log and in what a person reads', async () => {
    const list = [SITE, `${SITE}b`, `${SITE}c`];
    const { report, lines, brief, summary, scorecard, written, files } = await scanning(
      { own: { ...own, maxPages: 1, pages: { list, sitemap: null } } },
    );

    const words = '2 pages are past max-pages (1) and were not scanned';
    expect(report.own).toMatchObject({ pages: 1, dropped: 2 });
    expect(report.raw.rollcall).toMatchObject({ pages: [SITE], dropped: 2 });
    expect(lines).toEqual([CHECKING, `rollcall: ${words}`]);
    for (const text of [brief, summary, scorecard, written.get(files.html)]) expect(text).toContain(words);
  });

  it('says why no page was judged, in the log and in what a person reads', async () => {
    const away = (async () => new Response(null, {
      status: 301, headers: { location: 'https://www.a.test/' },
    })) as typeof fetch;
    const moved = (async (url: string, init: RequestInit) => (
      url.startsWith(SITE) ? away(url, init) : new Response('', { headers: { 'content-type': 'text/html' } })
    )) as typeof fetch;
    const { report, lines, brief, summary, scorecard, written, files } = await scanning({}, {}, moved);

    const words = `No page was judged. ${SITE}: redirects to https://www.a.test`;
    expect(report.own!.unjudged).toEqual({ url: SITE, reason: 'redirects to https://www.a.test' });
    expect(lines).toEqual([CHECKING, `rollcall: ${words}`]);
    for (const text of [brief, summary, scorecard, written.get(files.html)]) expect(text).toContain(words);
  });

  it('exits 1 on a failing rule with fail-on fail', async () => {
    const bare = (async () => new Response('not found', { status: 404 })) as typeof fetch;

    const { report, exitCode, failure } = await scanning({ failOn: 'fail' }, {}, bare);

    expect(report.rows.find((row) => row.ruleId === 'robots-txt')!.verdict).toBe('fail');
    expect(exitCode).toBe(1);
    expect(failure).toMatch(/fail-on is fail/);
  });

  it('says that a mixed run is not meant, and keeps a row for every rule', async () => {
    const { report, lines } = await scanning({ scanners: ['afdocs', 'rollcall'] });

    expect(lines).toEqual([CHECKING, MIXED_NOTE]);
    expect(report.own).toMatchObject({ mixed: true, pages: 1 });
    expect(report.rows).toHaveLength(loadCatalog().rules.length);
  });

  it('says that an accept entry for a rule the run left out was not used', async () => {
    const acceptList = [{ rule: 'robots-txt', reason: 'x', pin: null }];
    const exclude = [{ rule: 'robots-txt', reason: 'No crawlers here.' }];

    const { report, lines } = await scanning({ acceptList, own: { ...own, exclude } });

    expect(report.rows.map((row) => row.ruleId)).not.toContain('robots-txt');
    expect(report.acceptList!.unused).toEqual(['robots-txt']);
    expect(lines).toContain("accept-file: 'robots-txt' was not judged this run, so its entry was not used");
  });
});

// The real own scanner and the real Ahrefs add-on, against a public site and an API that are both stubs.
describe('run: add-ons', () => {
  const SITE = 'https://a.test/';
  const KEY = 'test-key-0000-0000-0000';
  const API = 'https://api.ahrefs.com/';
  const NAMED = { ahrefs: { project: 1234567 } };
  // one rule of the catalog for each state that a finding's rule can have
  const RULES = {
    passes: 'robots-txt', fails: 'llms-txt', excluded: 'content-dates', outside: 'agent-checkout', hosted: 'ai-citations',
  };
  const mapped = loadCatalog();
  const catalog = {
    ...mapped,
    rules: mapped.rules.map((rule) => {
      const [state] = Object.entries(RULES).find(([, id]) => id === rule.id) ?? [];
      return state === undefined ? rule : { ...rule, checks: { ...rule.checks, ahrefs: [state] } };
    }),
  };
  const own: OwnOptions = {
    site: SITE, profiles: ['content'], dns: ['a.test'], maxPages: 200, local: false, addons: NAMED,
    exclude: [{ rule: RULES.excluded, reason: 'No dates here.' }], pages: { list: [SITE], sitemap: null },
  };
  const issues = (...names: string[]) => () => Response.json({
    issues: names.map((name) => ({ name, category: 'AI Discoverability', importance: 'Error', crawled: 3 })),
  });
  const everyState = issues(...Object.keys(RULES), 'mapped by no rule');

  afterEach(() => vi.restoreAllMocks());

  async function scanning({ api = everyState, key = KEY, over = {}, env = {}, site, resolve }: {
    api?: () => Response | Promise<Response>; key?: string; over?: Partial<Options>;
    env?: Parameters<typeof stubEnv>[0]; site?: () => Response; resolve?: () => Promise<string[]>;
  } = {}) {
    const lines: string[] = [];
    const asked: string[] = [];
    const written = new Map<string, string>();
    const stubbed = stubEnv({
      catalog, writeFile: async (path, data) => { written.set(path, data); },
      readEnv: (name) => (name === 'AHREFS_API_KEY' ? key : undefined), ...env,
    }, (line) => lines.push(line));
    if (resolve !== undefined) stubbed.deps.resolve = resolve;
    stubbed.deps.fetch = (async (url: string) => {
      asked.push(url);
      if (url.startsWith(API)) return api();
      if (site !== undefined) return site();
      const [type, body] = {
        [SITE]: ['text/html', '<title>T</title><h1>T</h1><p>Text.</p>'], [`${SITE}robots.txt`]: ['text/plain', 'User-agent: *\nAllow: /\n'],
      }[url] ?? [];
      return new Response(body ?? 'not found', { status: body === undefined ? 404 : 200, headers: { 'content-type': type ?? 'text/plain' } });
    }) as typeof fetch;
    const options: Options = { ...OPTIONS, urls: [SITE], scanners: ['rollcall'], own, ...over };
    const result = await run(options, stubbed);
    return { ...result, lines, asked, written, toApi: asked.filter((url) => url.startsWith(API)) };
  }
  type Scan = Awaited<ReturnType<typeof scanning>>;

  // everything that a finding must not reach
  const judged = ({ report, exitCode, failure, written, files }: Scan) => {
    const { addons: _addons, ...rest } = report;
    const named = new Set([files.json, files.scorecard, files.html]);     // these show the findings
    return {
      report: JSON.stringify(rest), exitCode, failure,
      files: Object.fromEntries([...written].filter(([path]) => !named.has(path))),
    };
  };

  it('puts the findings in a block of their own, each with its rule', async () => {
    const { report, lines, toApi, written, files } = await scanning();

    expect(toApi).toHaveLength(1);
    expect(lines).toContain("ahrefs: calling api.ahrefs.com for Ahrefs's own data; no URL of the site is sent");
    expect(report.schemaVersion).toBe(1);
    expect(report.addons).toMatchObject([{ addon: 'ahrefs', available: true, reason: null, asOf: "as of Ahrefs' last crawl" }]);
    expect(Object.fromEntries(report.addons![0]!.findings.map(({ id, rule }) => [id, rule])))
      .toEqual({ ...RULES, 'mapped by no rule': null });
    expect(JSON.parse(written.get(files.json)!)).toEqual(report);
    // the states are what their names say
    const verdicts = Object.fromEntries(report.rows.map(({ ruleId, verdict }) => [ruleId, verdict]));
    expect(verdicts).toMatchObject({ [RULES.passes]: 'pass', [RULES.fails]: 'fail' });
    for (const id of [RULES.excluded, RULES.outside, RULES.hosted]) expect(verdicts).not.toHaveProperty(id);
    expect(report.own!.excluded.map(({ rule }) => rule)).toEqual([RULES.excluded]);
    expect(report.own!.notChecked).toContainEqual({ rule: RULES.hosted, why: 'hosted' });
  });

  it.each<[string, Partial<Options>, (() => Response) | undefined]>([
    ['a run', {}, undefined],
    ['a run with fail-on fail', { failOn: 'fail' }, undefined],
    ['a run with an accept list', { failOn: 'fail', acceptList: [{ rule: RULES.fails, reason: 'x', pin: null }] }, undefined],
    ['a mixed run', { failOn: 'fail', scanners: ['afdocs', 'rollcall'] }, undefined],
    ['a run whose own scanner is unavailable', {
      failOn: 'fail', own: { ...own, pages: { list: [], sitemap: { url: `${SITE}sitemap.xml`, include: [], exclude: [], sample: null } } },
    }, () => new Response('', { status: 500 })],
  ])('changes no verdict, count, file or exit code of %s', async (_name, over, site) => {
    const start = (addons: OwnOptions['addons'], api?: () => Response) =>
      scanning({ over: { ...over, own: { ...(over.own ?? own), addons } }, ...(site && { site }), ...(api && { api }) });
    const without = await start({});
    const found = await start(NAMED);

    expect(without.report).not.toHaveProperty('addons');
    expect(without.toApi).toEqual([]);
    expect(found.report.addons![0]!.findings).toHaveLength(6);
    expect(judged(found)).toEqual(judged(without));
    expect(Object.keys(judged(found).files)).toEqual(expect.arrayContaining([
      found.files.badge, found.files.failingPages, found.files.fixPrompts,
    ]));
    expect(judged(await start(NAMED, () => new Response('', { status: 503 })))).toEqual(judged(without));
  });

  it('does not make a run fail in which no rule fails', async () => {
    const { report, exitCode } = await scanning({
      site: () => new Response('', { status: 500 }),
      over: { failOn: 'fail', own: { ...own, pages: { list: [], sitemap: { url: `${SITE}sitemap.xml`, include: [], exclude: [], sample: null } } } },
    });
    expect(report.scanners[0]!.available).toBe(false);
    expect(report.addons![0]!.available).toBe(true);
    expect(exitCode).toBe(0);
  });

  it.each(['http://localhost:8787/', 'http://192.168.0.9/'])('asks nothing of the API for %s', async (site) => {
    const readEnv = vi.fn(() => KEY);
    const { report, toApi, asked, lines, exitCode } = await scanning({
      env: { readEnv }, over: { urls: [site], own: { ...own, site, local: true, pages: { list: [site], sitemap: null } } },
    });
    expect(asked.length).toBeGreaterThan(0);
    expect(toApi).toEqual([]);
    expect(readEnv).not.toHaveBeenCalled();
    expect(report.addons).toEqual([{ addon: 'ahrefs', available: false, reason: 'needs the public site', asOf: null, note: null, findings: [] }]);
    expect(lines).toContain('ahrefs: unavailable: needs the public site');
    expect(exitCode).toBe(0);
  });

  it('asks nothing of the API for a public name that leads to a private address', async () => {
    const { report, toApi, exitCode } = await scanning({ resolve: async () => ['10.0.0.5'] });
    expect(toApi).toEqual([]);
    expect(report.addons).toMatchObject([{ available: false, reason: 'needs the public site' }]);
    expect(exitCode).toBe(0);
  });

  it('starts beside the scanners, and not after them', async () => {
    let answer!: () => void;
    const adapters = stubs({ rollcall: stub('rollcall', () => new Promise<ScannerRun>((resolve) => {
      answer = () => resolve({ scanner: 'rollcall', available: false, reason: 'x' });
    }), null) });
    const { report } = await scanning({ env: { adapters }, api: () => { answer(); return everyState(); } });
    expect(report.addons![0]!.available).toBe(true);
  });

  it.each<[string, () => Promise<never>, string]>([
    ['throws what is no error', () => Promise.reject(KEY), 'unexpected error'],
    ['never settles', () => new Promise(() => {}), 'no result within the 60 second limit'],
  ])('ends, and writes every file, with an add-on that %s', async (_name, broken, reason) => {
    vi.spyOn(ADDONS.ahrefs, 'run').mockImplementation(broken);
    const { report, exitCode, written, files, lines } = await scanning({
      env: { startTimer: (ms, expire) => {
        if (ms === 60_000) setImmediate(expire);
        return () => {};
      } },
    });
    expect(report.addons).toMatchObject([{ available: false, reason }]);
    expect(report.scanners[0]!.available).toBe(true);
    expect([...written.keys()].sort()).toEqual(Object.values(files).sort());
    expect(exitCode).toBe(0);
    expect(lines.join('\n')).not.toContain(KEY);
  });

  it('is not part of an aggregate run', async () => {
    const readEnv = vi.fn(() => KEY);
    const { report, asked } = await scanning({ env: { readEnv }, over: { scanners: OPTIONS.scanners, own: null } });
    expect(readEnv).not.toHaveBeenCalled();
    expect(asked).toEqual([]);
    expect(report).not.toHaveProperty('addons');
  });

  it('says in the report why no findings may not mean a clean site', async () => {
    const { report, lines, written, files } = await scanning({ api: issues() });
    const note = 'the answer held no issue at all';
    expect(report.addons).toMatchObject([{ available: true, note, findings: [] }]);
    expect(JSON.parse(written.get(files.json)!)).toEqual(report);
    expect(lines).toContain(`ahrefs: note: ${note}`);
  });

  describe('the key', () => {
    const told = `Headers.append: "Bearer ${KEY}" is an invalid header value.`;
    const UNFIT = 'AHREFS_API_KEY holds a character that a key cannot have';
    const everything = ({ lines, written, brief, summary, scorecard, failure, report }: Scan) =>
      [...lines, ...written.keys(), ...written.values(), brief, summary, scorecard, failure, JSON.stringify(report)].join('\n');

    it.each<[string, string | null, { api?: () => Response | Promise<Response>; key?: string; late?: boolean }]>([
      ['an answer', null, {}],
      ['a refusal that repeats it', 'api.ahrefs.com answered 401: check AHREFS_API_KEY', { api: () => Response.json({ error: KEY, message: told }, { status: 401 }) }],
      ['a rejection that quotes it', 'api.ahrefs.com could not be reached', { api: () => Promise.reject(new TypeError(told, { cause: Object.assign(new Error(told), { code: KEY }) })) }],
      ['a timeout', 'no answer from api.ahrefs.com within 30 seconds', { api: () => new Promise<Response>(() => {}), late: true }],
      ['a key with a line break', UNFIT, { key: 'test-key-0000\ntest-key-0000' }],
      ['a key with a typographic quote', UNFIT, { key: '“test-key-0000”' }],
    ])('is in no line, file or text after %s', async (_name, reason, { api, key, late = false }) => {
      const scan = await scanning({
        ...(api && { api }), ...(key && { key }), over: { failOn: 'fail' },
        env: { startTimer: (ms, expire) => {
          // of the timers, only the one of the add-on's request is of 30 seconds
          if (late && ms === 30_000) setImmediate(expire);
          return () => {};
        } },
      });
      expect(scan.report.addons![0]!.reason).toBe(reason);
      expect(everything(scan)).not.toContain('test-key');
      expect(everything(scan)).not.toContain('Bearer');
    });

    it('is in no line, file or text when the API sends it as the name of an issue', async () => {
      const scan = await scanning({ api: issues(KEY, `Bearer ${KEY}`, 'other') });
      const [{ findings }] = scan.report.addons as [NonNullable<typeof scan.report.addons>[0]];
      expect(findings.map(({ id }) => id)).toEqual(['other']);
      expect(scan.lines).toContain('ahrefs: note: some entries of the answer could not be read (2 of 3)');
      expect(everything(scan)).not.toContain('test-key');
      expect(everything(scan)).not.toContain('Bearer');
    });
  });
});

describe('run: accept list', () => {
  // the rule that the stubbed afdocs answer lands on
  const ruleOf = (scanner: ScannerId) => loadCatalog().rules.find((rule) => rule.checks[scanner])!.id;
  const FAILING = ruleOf('afdocs');
  const failing = () => stubs({ afdocs: stub('afdocs', async () => available('afdocs', 'fail')) });
  const entry = (rule: string, pin: AcceptEntry['pin'] = null): AcceptEntry => (
    { rule, reason: 'A private reason.', pin }
  );
  const unused = () => loadCatalog().rules.at(-1)!.id;

  async function accepting(acceptList: AcceptEntry[] | null, adapters = failing()) {
    const lines: string[] = [];
    const written = new Map<string, string>();
    const result = await run(
      { ...OPTIONS, failOn: 'fail', acceptList },
      stubEnv(
        { adapters, writeFile: async (path, data) => { written.set(path, data); } },
        (line) => lines.push(line),
      ),
    );
    return { ...result, lines: lines.filter((line) => line.startsWith('accept-file:')), written };
  }

  it('exits 0 when the only failure is accepted', async () => {
    const { report, exitCode, failure, written, files } = await accepting([entry(FAILING)]);

    expect([exitCode, failure]).toEqual([0, null]);
    expect(report.tally).toMatchObject({ fail: 0, accepted: 1 });
    expect(written.get(files.json)).toBe(renderJson(report));
  });

  it('exits 1 when another rule still fails, and counts only that one', async () => {
    const adapters = stubs({
      isitagentready: stub('isitagentready', async () => available('isitagentready', 'fail')),
      afdocs: stub('afdocs', async () => available('afdocs', 'fail')),
    });
    const before = (await accepting(null, adapters)).report.tally.fail;
    expect(before).toBe(2);

    const { exitCode, failure } = await accepting([entry(FAILING)], adapters);

    expect(exitCode).toBe(1);
    expect(failure).toMatch(/^1 rule fails, and fail-on is fail/);
  });

  it('logs the count, each unused entry and each broken pin, with no reason or message', async () => {
    const passing = ruleOf('isitagentready');
    const { lines, report } = await accepting([
      entry(unused()), entry(passing), entry(FAILING, { afdocs: ['An old message.'] }),
    ]);
    const verdict = (id: string) => report.rows.find((row) => row.ruleId === id)!.verdict;
    expect([verdict(passing), verdict(unused())]).toEqual(['pass', 'skip']);

    expect(lines).toEqual([
      'accept-file: 0 rules accepted',
      `accept-file: '${unused()}' was not judged this run, so its entry was not used`,
      `accept-file: '${passing}' passes, so its entry may no longer be needed`,
      `accept-file: '${FAILING}' is not accepted, its pin does not match: afdocs`,
    ]);
  });

  it('counts one accepted rule in the singular', async () => {
    expect((await accepting([entry(FAILING)])).lines).toEqual([`accept-file: 1 rule accepted: ${FAILING}`]);
  });

  it('names the accepted rules in the log, 20 at most, and no reason or message', async () => {
    const { rules } = loadCatalog();
    const mapped = rules.filter((rule) => rule.checks.afdocs);
    const answer = (count: number) => stubs({
      afdocs: stub('afdocs', async () => availableRun('afdocs', ...mapped.slice(0, count).map(
        (rule) => checkResult('afdocs', rule.checks.afdocs![0]!, 'fail'),
      ))),
    });
    const entries = mapped.slice(0, 22).map(({ id }) => entry(id));
    const ids = entries.map(({ rule }) => rule);

    expect((await accepting(entries.slice(0, 20), answer(20))).lines)
      .toEqual([`accept-file: 20 rules accepted: ${ids.slice(0, 20).join(', ')}`]);
    expect((await accepting(entries, answer(22))).lines)
      .toEqual([`accept-file: 22 rules accepted: ${ids.slice(0, 20).join(', ')} and 2 more`]);
  });

  it('names every scanner of a broken pin on one line', async () => {
    const adapters = stubs({
      isagentready: stub('isagentready', async () => available('isagentready', 'fail')),
      afdocs: stub('afdocs', async () => available('afdocs', 'fail')),
    });
    const { rows } = (await accepting(null, adapters)).report;
    const [first] = rows.filter((row) => row.verdict === 'fail');
    const scanners = Object.keys(first!.cells).filter((id) => first!.cells[id as ScannerId]!.status === 'fail');

    const { lines } = await accepting([entry(first!.ruleId, { [scanners[0]!]: ['old'] })], adapters);

    expect(lines).toHaveLength(2);
    expect(lines[1]).toBe(
      `accept-file: '${first!.ruleId}' is not accepted, its pin does not match: ${scanners.join(', ')}`,
    );
  });

  describe('with several URLs, through the real adapter', () => {
    const RULE = ruleOf('isitagentready');
    const checkId = loadCatalog().rules.find(({ id }) => id === RULE)!.checks.isitagentready![0]!;

    // one URL per answer; an answer is the message it fails with, or null for a pass
    async function scanning(answers: Array<string | null>, pin: AcceptEntry['pin']) {
      const queue = [...answers];
      const env = stubEnv({ adapters: stubs({ isitagentready }) });
      env.deps.fetch = async () => {
        const message = queue.shift();
        const check = message === null ? { status: 'pass', message: 'Fine.' } : { status: 'fail', message };
        return new Response(JSON.stringify({ checks: { group: { [checkId]: check } } }));
      };
      const result = await run({
        ...OPTIONS,
        urls: answers.map((_, index) => `https://a.test/${index}`),
        scanners: ['isitagentready'],
        failOn: 'fail',
        acceptList: [entry(RULE, pin)],
      }, env);
      return { ...result, row: result.report.rows.find((row) => row.ruleId === RULE)! };
    }

    it('counts a rule again when another URL starts failing for a different cause', async () => {
      const pin = { isitagentready: ['Known cause.'] };
      const before = await scanning(['Known cause.', null], pin);
      const after = await scanning(['Known cause.', 'Different new cause.'], pin);

      expect([before.exitCode, before.report.tally.fail, before.report.tally.accepted]).toEqual([0, 0, 1]);
      expect([after.exitCode, after.report.tally.fail, after.report.tally.accepted]).toEqual([1, 1, 0]);
      expect(after.row.accepted).toBeUndefined();
      expect(after.scorecard).toContain('    - Pinned: Known cause.\n    - Now: Different new cause.\n');
      expect(after.summary).toContain('Different new cause.');
    });

    it('accepts the rule when both messages are pinned', async () => {
      const { exitCode, report } = await scanning(
        ['Known cause.', 'Different new cause.'], { isitagentready: ['Known cause.', 'Different new cause.'] },
      );

      expect([exitCode, report.tally.fail, report.tally.accepted]).toEqual([0, 0, 1]);
    });

    it('still accepts the rule when one of the pinned messages is gone', async () => {
      const { exitCode, report } = await scanning(
        [null, 'Different new cause.'], { isitagentready: ['Known cause.', 'Different new cause.'] },
      );

      expect([exitCode, report.tally.accepted]).toEqual([0, 1]);
    });

    it('shows both messages of a rule accepted without a pin', async () => {
      const { scorecard, row } = await scanning(['Known cause.', 'Different new cause.'], null);

      expect(scorecard).toContain('  - IsItAgentReady 🔴 (2/2 pages):\n    - Known cause.\n    - Different new cause.\n');
      expect(row.accepted!.messages).toEqual({ isitagentready: ['Known cause.', 'Different new cause.'] });
      expect(row.cells.isitagentready!.message).toBe('Known cause.');
    });
  });

  it('adds nothing to the report without a file', async () => {
    const { report, written, files, lines } = await accepting(null);
    const runs = await Promise.all((OPTIONS.scanners as ExternalScannerId[]).map(
      (id) => failing()[id].run({ urls: OPTIONS.urls, afdocsConfig: null, own: null }, stubEnv().deps),
    ));
    const env = stubEnv();

    expect(written.get(files.json)).toBe(renderJson(consolidate({
      catalog: env.catalog, runs, urls: OPTIONS.urls, tool: env.tool, now: env.now,
    })));
    expect(report).not.toHaveProperty('acceptList');
    expect(report.tally).not.toHaveProperty('accepted');
    expect(report.rows.filter((row) => 'accepted' in row)).toEqual([]);
    expect(lines).toEqual([]);
  });
});

describe('run: deadlines', () => {
  function timers() {
    const started: Array<{ ms: number; expire: () => void; cancelled: boolean }> = [];
    const startTimer = (ms: number, expire: () => void) => {
      const timer = { ms, expire, cancelled: false };
      started.push(timer);
      return () => { timer.cancelled = true; };
    };
    return { started, startTimer };
  }

  it.each<[ScannerId, number]>([['isitagentready', 10], ['isagentready', 10], ['afdocs', 45]])(
    'records %s as unavailable after %i minutes and reports the others',
    async (hung, minutes) => {
      const { started, startTimer } = timers();
      const lines: string[] = [];
      const adapters = stubs({ [hung]: stub(hung, () => new Promise<ScannerRun>(() => {})) });
      const written: string[] = [];

      const done = run(OPTIONS, stubEnv(
        { adapters, startTimer, writeFile: async (path) => { written.push(path); } },
        (line) => lines.push(line),
      ));
      await new Promise((resolve) => setImmediate(resolve));
      const timer = started[OPTIONS.scanners.indexOf(hung)]!;
      expect(timer).toMatchObject({ ms: minutes * 60_000, cancelled: false });
      timer.expire();
      const { report, exitCode } = await done;

      const reason = `no result within the ${minutes} minute limit`;
      expect(report.scanners.map((s) => [s.scanner, s.reason]))
        .toEqual(OPTIONS.scanners.map((id) => [id, id === hung ? reason : null]));
      expect(lines).toContain(`${hung}: scan failed: ${reason}`);
      expect(exitCode).toBe(0);
      expect(written).toHaveLength(6);
      expect(started.map((t) => t.cancelled)).toEqual([true, true, true]);
    },
  );

  it('cancels the timer of an adapter that throws at once', async () => {
    const { started, startTimer } = timers();
    const adapters = stubs({ afdocs: stub('afdocs', () => { throw new Error('now'); }) });
    await run({ ...OPTIONS, scanners: ['afdocs'] }, stubEnv({ adapters, startTimer }));
    expect(started.map((t) => t.cancelled)).toEqual([true]);
  });
});

describe('run: detail', () => {
  it.each<unknown>([new Error('odd data'), 'odd data'])(
    'writes the files without the section of an adapter whose detail throws %s',
    async (thrown) => {
      const lines: string[] = [];
      const adapters = stubs({
        isagentready: { ...stub('isagentready'), detail: () => { throw thrown; } },
      });
      const written: string[] = [];

      const { scorecard } = await run(OPTIONS, stubEnv(
        { adapters, writeFile: async (path) => { written.push(path); } },
        (line) => lines.push(line),
      ));

      expect(written).toHaveLength(6);
      expect(scorecard).not.toContain('<b>isagentready detail</b>');
      expect(scorecard).toContain('<b>afdocs detail</b>');
      expect(lines).toContain('isagentready: detail not rendered: odd data');
    },
  );
});

describe('finish', () => {
  afterEach(() => vi.useRealTimers());

  it('sets the exit code, and exits after a grace period only if something still runs', () => {
    vi.useFakeTimers();
    const exit = vi.fn<() => never>();
    const proc = { exitCode: undefined as number | undefined, exit };

    finish(1, proc);

    expect(proc.exitCode).toBe(1);
    vi.advanceTimersByTime(4999);
    expect(exit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(exit).toHaveBeenCalledOnce();
  });
});

describe('liveEnv', () => {
  it('has the real adapters and writes files, making their folder', async () => {
    const lines: string[] = [];
    const env = liveEnv((line) => lines.push(line));

    expect(Object.entries(env.adapters).map(([key, a]) => [key, a.id]))
      .toEqual([
        ['isitagentready', 'isitagentready'], ['isagentready', 'isagentready'], ['afdocs', 'afdocs'],
        ['rollcall', 'rollcall'],
      ]);
    expect(env.tool).toBe(TOOL);
    expect(env.fixes).toBe(loadFixes());
    expect(Buffer.from(env.font, 'base64').subarray(0, 4).toString()).toBe('wOF2');
    expect(env.runUrl).toBeNull();
    vi.stubEnv('ROLLCALL_TEST_SECRET', 'a value');
    expect(env.readEnv('ROLLCALL_TEST_SECRET')).toBe('a value');
    vi.unstubAllEnvs();
    expect(env.readEnv('ROLLCALL_TEST_SECRET')).toBeUndefined();
    expect(env.deps.fetch).toBe(globalThis.fetch);
    expect(env.deps.lookup).toBeTypeOf('function');
    // an address is its own, without a question to a resolver
    await expect(env.deps.resolve('127.0.0.1')).resolves.toEqual(['127.0.0.1']);
    await env.deps.sleep(0);
    env.deps.log('line');
    let fired = 0;
    env.deps.startTimer(0, () => { fired += 1; })();
    await new Promise<void>((resolve) => env.deps.startTimer(1, resolve));
    expect(fired).toBe(0);
    expect(lines).toEqual(['line']);

    const folder = await mkdtemp(join(tmpdir(), 'rollcall-'));
    try {
      const path = join(folder, 'a', 'b.txt');
      await env.writeFile(path, 'data');
      expect(await readFile(path, 'utf8')).toBe('data');
    } finally {
      await rm(folder, { recursive: true });
    }
  });

  it('counts the time the thread is idle, which only grows', async () => {
    const env = liveEnv(() => {});
    // the loop has to run before there is idle time
    await new Promise((resolve) => setTimeout(resolve, 1));
    const before = env.deps.idle();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const after = env.deps.idle();
    expect(after).toBeGreaterThan(before);
    expect(env.deps.idle()).toBeGreaterThanOrEqual(after);
  });
});
