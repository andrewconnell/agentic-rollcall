import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AcceptEntry } from '../src/accept.ts';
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
    site: SITE, profiles: 'all', dns: ['localhost'], exclude: [], maxPages: 200, local: true,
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
