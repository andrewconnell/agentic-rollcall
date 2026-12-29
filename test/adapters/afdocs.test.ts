import { readFileSync } from 'node:fs';
import type { ReportResult, ScoreResult } from 'afdocs';
import { describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { afdocs, createAfdocs, toChecks } from '../../src/adapters/afdocs.ts';
import type { CheckResult, Deps, ScanInput, ScannerRun, Status } from '../../src/types.ts';

interface Fixture {
  report: ReportResult;
  score: ScoreResult;
}

function recorded(file: string): Fixture {
  const path = new URL(`../fixtures/afdocs/${file}`, import.meta.url);
  return JSON.parse(readFileSync(path, 'utf8')) as Fixture;
}

function fixture(): Fixture {
  return recorded('report.json');
}

const CONFIG = config(readFileSync(new URL('../fixtures/afdocs/config.yml', import.meta.url), 'utf8'));
const PRIMARY = 'https://primary.example.com/';

// a config as src/inputs.ts reads it from a file
function config(content: string): NonNullable<ScanInput['afdocsConfig']> {
  return parse(content) as NonNullable<ScanInput['afdocsConfig']>;
}

function deps() {
  return { fetch: vi.fn(), sleep: vi.fn(), log: vi.fn(), startTimer: vi.fn(() => () => {}) } satisfies Deps;
}

function stub(report: ReportResult = fixture().report) {
  return vi.fn(async (_url: string, _options?: object) => report);
}

async function scan(
  runner: ReturnType<typeof stub>,
  afdocsConfig: ScanInput['afdocsConfig'] = null,
): Promise<ScannerRun> {
  return createAfdocs(runner).run({ urls: [PRIMARY], afdocsConfig }, deps());
}

function reason(run: ScannerRun): string {
  if (run.available) throw new Error('expected an unavailable run');
  return run.reason;
}

// A report of these checks, and a score that has these pages per tag.
function checks(
  results: Array<[string, string]>,
  tags?: Record<string, Array<[string, Array<[string, string]>]>>,
): CheckResult[] {
  const report = {
    results: results.map(([id, status]) => ({ id, status, category: 'c', message: id })),
  };
  const score = tags && {
    tagScores: Object.fromEntries(
      Object.entries(tags).map(([tag, items]) => [
        tag,
        {
          checks: items.map(([checkId, pages]) => ({
            checkId,
            pages: pages.map(([url, status]) => ({ url, status })),
          })),
        },
      ]),
    ),
  };
  return toChecks(report as unknown as ReportResult, (score ?? {}) as unknown as ScoreResult);
}

describe('afdocs toChecks', () => {
  it('gives one result per check of the report, linked to the spec', () => {
    const { report, score } = fixture();
    const results = toChecks(report, score);

    expect(results.map((result) => result.checkId)).toEqual(report.results.map(({ id }) => id));
    for (const [index, result] of results.entries()) {
      const source = report.results[index]!;
      expect(result.scanner).toBe('afdocs');
      expect(result.message).toBe(source.message);
      expect(result.link).toBe(report.checkDefinitions?.[source.id]?.specUrl);
    }
  });

  it('takes the pages of a tagged check from the tags, and its status from afdocs', () => {
    const { report, score } = fixture();
    const id = 'markdown-content-parity';
    const tagged = Object.values(score.tagScores!).flatMap(
      (tag) => tag.checks.find((check) => check.checkId === id)!.pages,
    );
    const result = toChecks(report, score).find((check) => check.checkId === id)!;

    expect(tagged.map((page) => page.status)).toContain('fail');
    expect(result.pages).toEqual(tagged);
    expect(result.status).toBe(report.results.find((check) => check.id === id)!.status);
  });

  it('gives no pages and keeps the status of an untagged check', () => {
    const { report, score } = fixture();
    const result = toChecks(report, score).find((check) => check.checkId === 'llms-txt-exists');

    expect(result).toMatchObject({ status: 'pass', pages: [] });
  });

  it('joins the pages of every tag, once per URL, with the worst status', () => {
    const [result] = checks([['a', 'pass']], {
      one: [['a', [['u1', 'pass'], ['u2', 'fail']]]],
      two: [['a', [['u1', 'warn'], ['u2', 'pass'], ['u3', 'skip']]]],
    });

    expect(result).toMatchObject({
      status: 'pass',
      pages: [
        { url: 'u1', status: 'warn' },
        { url: 'u2', status: 'fail' },
        { url: 'u3', status: 'skip' },
      ],
    });
  });

  it.each([
    ['fail', 'pass'],
    ['pass', 'fail'],
    ['pass', 'warn'],
    ['warn', 'fail'],
    ['skip', 'fail'],
  ])('keeps the status %s that afdocs gave a check whose tagged pages %s', (own, page) => {
    const [result] = checks([['a', own]], { one: [['a', [['u1', page]]]] });

    expect(result).toMatchObject({ status: own, pages: [{ url: 'u1', status: page }] });
  });

  it('reads a page status it does not know as an error', () => {
    const [result] = checks([['a', 'pass']], { one: [['a', [['u1', 'later']]]] });

    expect(result?.pages).toEqual([{ url: 'u1', status: 'error' }]);
  });

  it('keeps an error as an error', () => {
    const results = checks([['a', 'error'], ['b', 'later']], {
      one: [['a', [['u1', 'fail']]]],
    });

    expect(results.map((result) => result.status)).toEqual(['error', 'error']);
  });

  it('gives no link and no pages without definitions or tags', () => {
    expect(checks([['a', 'warn']])).toEqual([
      { scanner: 'afdocs', checkId: 'a', status: 'warn', message: 'a', link: null, pages: [] },
    ]);
  });
});

// A report of one check with these details, whose pages have no tag.
function untagged(id: string, details: Record<string, unknown>, status = 'pass'): CheckResult {
  const report = { results: [{ id, status, category: 'c', message: id, details }] };
  return toChecks(report as unknown as ReportResult, {} as unknown as ScoreResult)[0]!;
}

describe('afdocs toChecks without tags', () => {
  it('names the pages of a recorded run with the afdocs defaults', () => {
    const { report, score } = recorded('untagged.json');
    const results = new Map(toChecks(report, score).map((check) => [check.checkId, check]));

    expect(score.tagScores).toBeUndefined();
    expect(results.get('markdown-url-support')).toMatchObject({
      status: 'fail',
      pages: expect.arrayContaining([
        { url: 'http://localhost:8787/', status: 'fail' },
        { url: 'http://localhost:8787/about.html', status: 'fail' },
      ]),
    });
    expect(results.get('page-size-html')?.pages.map((page) => page.status)).toEqual(['pass', 'pass']);
    expect(results.get('cache-header-hygiene')?.pages.map((page) => page.url)).toEqual([
      'http://localhost:8787/llms.txt',
      'http://localhost:8787/',
      'http://localhost:8787/about.html',
    ]);
    expect(results.get('llms-txt-exists')?.pages).toEqual([]);
    // it had no markdown page to read
    expect(results.get('llms-txt-directive-md')).toMatchObject({ status: 'fail', pages: [] });
  });

  it('takes the status afdocs gives a page directly', () => {
    const pageResults = ['pass', 'warn', 'fail', 'skip', 'later']
      .map((status, index) => ({ url: `u${index}`, status }));

    expect(untagged('markdown-content-parity', { pageResults }, 'fail')).toMatchObject({
      status: 'fail',
      pages: [
        { url: 'u0', status: 'pass' },
        { url: 'u1', status: 'warn' },
        { url: 'u2', status: 'fail' },
        { url: 'u3', status: 'skip' },
        { url: 'u4', status: 'error' },
      ],
    });
  });

  // each of these keeps its verdict in fields of its own
  it.each<[string, string, object, Status]>([
    ['content-negotiation', 'pageResults', { classification: 'html', status: 200 }, 'fail'],
    ['markdown-url-support', 'pageResults', { supported: true, status: 200 }, 'pass'],
    ['http-status-codes', 'pageResults', { classification: 'soft-404', status: 200 }, 'fail'],
    ['redirect-behavior', 'pageResults', { classification: 'cross-host', status: 301 }, 'warn'],
    ['auth-gate-detection', 'pageResults', { classification: 'auth-required', status: 401 }, 'fail'],
    ['llms-txt-directive-html', 'pageResults', { found: false }, 'fail'],
    ['llms-txt-directive-md', 'pageResults', { found: true, positionPercent: 80 }, 'warn'],
    ['tabbed-content-serialization', 'tabbedPages', { status: 'fail' }, 'fail'],
    ['section-header-quality', 'analyses', { hasGenericMajority: true }, 'fail'],
    ['cache-header-hygiene', 'endpointResults', { status: 'warn' }, 'warn'],
  ])('reads the pages of %s', (id, field, item, status) => {
    expect(untagged(id, { [field]: [{ url: 'u1', ...item }] }).pages).toEqual([{ url: 'u1', status }]);
  });

  it.each([
    ['pass', 'fail'],
    ['warn', 'fail'],
    ['fail', 'pass'],
  ])('keeps the status %s that afdocs gave a check whose pages %s', (own, page) => {
    const pageResults = [{ url: 'u1', status: page }, { url: 'u2', status: 'pass' }];

    expect(untagged('page-size-html', { pageResults }, own)).toMatchObject({
      status: own, pages: [{ url: 'u1', status: page }, { url: 'u2', status: 'pass' }],
    });
  });

  it('gives a page listed twice its worst status', () => {
    const analyses = [{ url: 'u1' }, { url: 'u1', hasGenericMajority: true }, { url: 'u1' }];

    expect(untagged('section-header-quality', { analyses }).pages)
      .toEqual([{ url: 'u1', status: 'fail' }]);
  });

  it.each([
    ['markdown-url-support', { supported: false, status: 0 }],
    ['content-negotiation', { classification: 'html', status: 0 }],
  ])('names a page that did not answer where afdocs counts it, in %s', (id, item) => {
    const pageResults = [{ url: 'u1', ...item, error: 'timed out' }, { url: 'u2', ...item }];

    expect(untagged(id, { pageResults }, 'fail').pages)
      .toEqual([{ url: 'u1', status: 'fail' }, { url: 'u2', status: 'fail' }]);
  });

  it('ignores an entry it cannot read, and a page afdocs left out', () => {
    const pageResults = [
      null, 'u0', { status: 'fail' }, { url: 7, status: 'fail' },
      { url: 'u1', status: 'fail', error: 'timed out' }, { url: 'u2', status: 'pass' },
    ];

    expect(untagged('page-size-html', { pageResults })).toMatchObject({
      status: 'pass', pages: [{ url: 'u2', status: 'pass' }],
    });
  });

  it.each([
    ['the check names no pages', 'pass', {}],
    ['the list is not one', 'pass', { pageResults: 'u1' }],
    ['the check could not run', 'error', { pageResults: [{ url: 'u1', status: 'fail' }] }],
    ['the check was skipped', 'skip', { pageResults: [{ url: 'u1', status: 'fail' }] }],
  ])('gives no pages when %s', (_name, status, details) => {
    expect(untagged('page-size-html', details, status)).toMatchObject({ status, pages: [] });
  });

  it('leaves the details alone when the pages have tags', () => {
    const page = (url: string, status: string) => ({ url, status });
    const report = {
      results: [{
        id: 'page-size-html', status: 'fail', category: 'c', message: 'm',
        details: { pageResults: [page('u1', 'fail'), page('u2', 'warn')] },
      }],
      urlTags: { u1: 'one' },
    } as unknown as ReportResult;
    const score = {
      tagScores: { one: { checks: [{ checkId: 'page-size-html', pages: [page('u1', 'pass')] }] } },
    } as unknown as ScoreResult;

    expect(toChecks(report, score)[0]?.pages).toEqual([page('u1', 'pass')]);
  });
});

describe('afdocs', () => {
  it('runs on this machine', () => {
    expect(afdocs.id).toBe('afdocs');
    expect(afdocs.sendsUrlsTo).toBeNull();
  });

  it('scans the primary URL with the afdocs defaults when there is no config', async () => {
    const runner = stub();
    const run = await scan(runner);
    const { report } = fixture();

    expect(runner.mock.calls).toEqual([[PRIMARY, {}]]);
    expect(run).toMatchObject({
      scanner: 'afdocs', available: true, scope: 'page-list', scopeCount: report.testedPages,
    });
    if (!run.available) return;
    const { score } = run.raw as Fixture;
    expect(run.headline).toEqual({ kind: 'score', score: score.overall, grade: score.grade });
    expect((run.raw as Fixture).report).toEqual(report);
    expect(run.checks).toEqual(toChecks(report, score));
  });

  it('has no page count when afdocs gives none', async () => {
    const { testedPages: _, ...report } = fixture().report;

    expect(await scan(stub(report))).not.toHaveProperty('scopeCount');
  });

  it('gives the pages and url of the config to the run', async () => {
    const runner = stub();
    await scan(runner, CONFIG);
    const { url, pages } = CONFIG;

    expect(runner.mock.calls).toEqual([
      [url, { curatedPages: pages, samplingStrategy: 'curated' }],
    ]);
  });

  it('gives the options and check lists of the config to the run', async () => {
    const runner = stub();
    const given = config([
      'checks: [a]',
      'skipChecks: [b]',
      'options:',
      '  maxLinksToTest: 5',
      "  parityExclusions: ['[data-x]']",
      '  thresholds: { pass: 10 }',
      '  transferThresholds: { fail: 20 }',
    ].join('\n'));
    await scan(runner, given);

    expect(runner.mock.calls).toEqual([[PRIMARY, {
      checkIds: ['a'],
      skipCheckIds: ['b'],
      maxLinksToTest: 5,
      parityExclusions: ['[data-x]'],
      thresholds: { pass: 10, fail: 100_000 },
      transferThresholds: { pass: 1_000_000, fail: 20 },
    }]]);
  });

  it('takes a page given as text', async () => {
    const runner = stub();
    await scan(runner, config('pages: [https://example.com/a]'));

    expect(runner.mock.calls[0]?.[1]).toEqual({
      curatedPages: ['https://example.com/a'],
      samplingStrategy: 'curated',
    });
  });

  it.each([new Error('boom'), 'boom'])('is unavailable when the run throws %o', async (thrown) => {
    const runner = stub();
    runner.mockRejectedValue(thrown);

    expect(await scan(runner)).toEqual({ scanner: 'afdocs', available: false, reason: 'boom' });
  });
});

describe('afdocs.renderDetail', () => {
  const renderDetail = (raw: unknown) => afdocs.renderDetail(raw, PRIMARY);

  it('lists the score of each section and the diagnostics', () => {
    const raw = fixture();
    const detail = renderDetail(raw);
    const rows = detail.split('\n').filter((line) => line.startsWith('|')).slice(2);

    expect(rows).toEqual(
      Object.entries(raw.score.tagScores!).map(
        ([tag, { score, grade, pageCount }]) => `| ${tag} | ${score} | ${grade} | ${pageCount} |`,
      ),
    );
    expect(raw.score.diagnostics.length).toBeGreaterThan(0);
    for (const { severity, message, resolution } of raw.score.diagnostics) {
      expect(detail).toContain(`- **${severity}:** ${message}\n  - What to do: ${resolution}\n`);
    }
  });

  it('keeps each value on its line', () => {
    const detail = renderDetail({
      score: {
        tagScores: { 'a | b\nc': { score: 1, grade: 'F', pageCount: 2 } },
        diagnostics: [{ severity: 'info', message: 'one\ntwo', resolution: 'x\ny' }, null],
      },
    });

    expect(detail).toContain('| a \\| b c | 1 | F | 2 |');
    expect(detail).toContain('- **info:** one two\n  - What to do: x y\n');
  });

  it('escapes a diagnostic, and leaves out a resolution it does not have', () => {
    const detail = renderDetail({
      score: { diagnostics: [
        { severity: '<b>', message: '[a](https://evil.test)', resolution: '<img src=x>' },
        { severity: 'info', message: 'no resolution' },
      ] },
    });

    expect(detail.split('\n').slice(2)).toEqual([
      '- **&lt;b&gt;:** \\[a\\](https://evil.test)',
      '  - What to do: &lt;img src=x&gt;',
      '- **info:** no resolution',
      '',
    ]);
  });

  it('cuts a long diagnostic', () => {
    const long = 'x'.repeat(5000);
    const detail = renderDetail({
      score: { diagnostics: [{ severity: 'info', message: long, resolution: long }] },
    });

    expect(detail.match(/x+…/g)).toHaveLength(2);
    expect(detail.length).toBeLessThan(5000);
  });

  it('marks a missing value and skips a section that is not an object', () => {
    const detail = renderDetail({ score: { tagScores: { a: {}, b: null } } });
    const rows = detail.split('\n').filter((line) => line.startsWith('|')).slice(2);

    expect(rows).toEqual(['| a | – |  | – |']);
  });

  it.each([
    ['no section is readable', { score: { tagScores: { a: null }, diagnostics: [null] } }],
    ['there are no tags or diagnostics', { score: { diagnostics: [] } }],
    ['there is no score', {}],
    ['raw is not an object', undefined],
  ])('adds nothing when %s', (_name, raw) => {
    expect(renderDetail(raw)).toBe('');
  });
});
