import { describe, expect, it } from 'vitest';
import type { AddonResult } from '../src/addons/index.ts';
import { parseCatalog } from '../src/catalog.ts';
import { catalogDrift, consolidate, reportDrift, sameUrl, type OwnRun } from '../src/consolidate.ts';
import { MESSAGE_CAP } from '../src/render/markdown.ts';
import type { AddonReport, CheckResult, PageStatus, Report, ScannerRun, Status } from '../src/types.ts';
import { availableRun as available, catalogRule as rule, checkResult as check, JOBS, SOURCES } from './stubs.ts';

// 'llms-txt' is listed first but its category comes second; afdocs has no
// robots.txt check.
const catalog = parseCatalog({
  version: 1,
  categories: ['discovery', 'content'],
  jobs: JOBS,
  sources: SOURCES,
  rules: [
    rule('llms-txt', 'content', 'page', {
      isitagentready: ['llmsTxt'], isagentready: ['llms-txt'], afdocs: ['llms-exists', 'llms-valid'],
    }),
    rule('robots-txt', 'discovery', 'site', {
      isitagentready: ['robotsTxt'], isagentready: ['robots-txt'],
    }),
    rule('markdown', 'content', 'page', {
      isitagentready: ['markdown'], afdocs: ['markdown-negotiation'],
    }),
  ],
});

// one run per scanner, each answering for llms-txt
function llms(a: Status, b: Status, c: Status): ScannerRun[] {
  return [
    available('isitagentready', check('isitagentready', 'llmsTxt', a)),
    available('isagentready', check('isagentready', 'llms-txt', b)),
    available('afdocs', check('afdocs', 'llms-exists', c)),
  ];
}

function report(runs: ScannerRun[], urls = ['https://x.test/']) {
  return consolidate({
    catalog, runs, urls,
    tool: { name: 'agentic-rollcall', version: '1.2.3' },
    now: new Date('2026-01-02T03:04:05.000Z'),
  });
}

function row(runs: ScannerRun[], id = 'llms-txt', urls?: string[]) {
  const found = report(runs, urls).rows.find((r) => r.ruleId === id);
  if (found === undefined) throw new Error(`no row ${id}`);
  return found;
}

describe('consolidate: verdicts and flags', () => {
  it.each<[Status, Status, Status, string, string | null]>([
    ['pass', 'pass', 'pass', 'pass', null],
    ['pass', 'fail', 'skip', 'fail', 'disagreement'],
    ['pass', 'warn', 'skip', 'warn', null],
    ['pass', 'skip', 'skip', 'pass', null],
    ['pass', 'error', 'skip', 'pass', null],
    ['warn', 'fail', 'skip', 'fail', null],
    ['skip', 'error', 'skip', 'skip', null],
  ])('%s + %s + %s -> %s, flag %s', (a, b, c, verdict, flag) => {
    expect(row(llms(a, b, c))).toMatchObject({ verdict, flag });
  });

  it('does not count a skip row as applicable', () => {
    const { tally } = report(llms('skip', 'error', 'skip'));
    expect(tally).toEqual({ pass: 0, warn: 0, fail: 0, skip: 3, applicable: 0 });
  });

  const scoped = [
    available('isitagentready', check('isitagentready', 'markdown', 'pass')),
    available('afdocs', check('afdocs', 'markdown-negotiation', 'fail', [
      { url: 'https://x.test/a/', status: 'fail' },
      { url: 'https://x.test/b/', status: 'fail' },
    ])),
  ];

  it('flags a scope difference when the failing pages were not listed', () => {
    expect(row(scoped, 'markdown').flag).toBe('scope-difference');
  });

  it('takes a site-level pass as an answer for the primary URL only', () => {
    expect(row(scoped, 'markdown', ['https://x.test/', 'https://x.test/a']).flag)
      .toBe('scope-difference');
    expect(row(scoped, 'markdown', ['https://x.test/a', 'https://x.test/']).flag)
      .toBe('disagreement');
  });

  const urls = ['https://x.test/', 'https://x.test/a'];
  // isitagentready judged both URLs, with these answers
  const perUrl = (primary: Status, secondary: Status, worst: Status): ScannerRun => available(
    'isitagentready',
    check('isitagentready', 'llmsTxt', worst, [
      { url: urls[0]!, status: primary }, { url: urls[1]!, status: secondary },
    ]),
  );
  const sitePass = available('isagentready', check('isagentready', 'llms-txt', 'pass'));
  const afdocsFails = (url: string): ScannerRun => available(
    'afdocs', check('afdocs', 'llms-exists', 'fail', [{ url, status: 'fail' }]),
  );

  it.each<[string, ScannerRun[], string | null]>([
    ['only a secondary URL fails beside a site-level pass',
      [perUrl('pass', 'fail', 'fail'), sitePass], 'scope-difference'],
    ['the primary URL fails beside a site-level pass',
      [perUrl('fail', 'pass', 'fail'), sitePass], 'disagreement'],
    ['a URL fails that another scanner passed',
      [perUrl('pass', 'pass', 'pass'), afdocsFails('https://x.test/a/')], 'disagreement'],
    ['only one of two passing scanners judged the page that fails',
      [perUrl('pass', 'pass', 'pass'), sitePass, afdocsFails('https://x.test/a')], 'disagreement'],
    ['two scanners fail pages the passing one did not judge',
      [perUrl('pass', 'fail', 'fail'), sitePass, afdocsFails('https://x.test/c')],
      'scope-difference'],
    ['a passed page sits in a failing cell and no scanner passes',
      [perUrl('pass', 'fail', 'fail'), afdocsFails('https://x.test/')], null],
  ])('when %s', (_name, runs, flag) => {
    expect(row(runs, 'llms-txt', urls).flag).toBe(flag);
  });

  // afdocs passes a check on a threshold, so some pages may still fail
  const afdocsPasses = available('afdocs', check('afdocs', 'llms-exists', 'pass', [
    { url: 'https://x.test/a', status: 'fail' }, { url: 'https://x.test/b', status: 'pass' },
  ]));
  const failsAt = (url: string): ScannerRun => available(
    'isitagentready', check('isitagentready', 'llmsTxt', 'fail', [{ url, status: 'fail' }]),
  );

  it('passes a rule whose passing cell has failing pages, and still counts them', () => {
    expect(row([afdocsPasses])).toMatchObject({
      verdict: 'pass', flag: null,
      cells: { afdocs: { status: 'pass', failingPages: 1, testedPages: 2 } },
    });
  });

  it.each<[string, ScannerRun, string]>([
    ['on the page it failed too', failsAt('https://x.test/a/'), 'scope-difference'],
    ['on a page it passed', failsAt('https://x.test/b'), 'disagreement'],
    ['and names no page',
      available('isagentready', check('isagentready', 'llms-txt', 'fail')), 'disagreement'],
  ])('beside a pass with failing pages, when another scanner fails %s', (_name, run, flag) => {
    expect(row([run, afdocsPasses])).toMatchObject({ verdict: 'fail', flag });
  });

  it('flags a disagreement when a failing cell has pages but none failing', () => {
    const runs = [
      available('isitagentready', check('isitagentready', 'markdown', 'pass')),
      available('afdocs', check('afdocs', 'markdown-negotiation', 'fail', [
        { url: 'https://x.test/a', status: 'pass' },
      ])),
    ];
    expect(row(runs, 'markdown').flag).toBe('disagreement');
  });

  it('flags a disagreement when any one of two failing cells is one', () => {
    const runs = [
      available('isitagentready', check('isitagentready', 'llmsTxt', 'pass')),
      available('isagentready', check('isagentready', 'llms-txt', 'fail')),
      available('afdocs', check('afdocs', 'llms-exists', 'fail', [
        { url: 'https://x.test/a', status: 'fail' },
      ])),
    ];
    expect(row(runs).flag).toBe('disagreement');
  });
});

describe('consolidate: cells', () => {
  it('takes the worst of one scanner\'s mapped checks', () => {
    const runs = [available(
      'afdocs',
      check('afdocs', 'llms-exists', 'pass', [
        { url: 'https://x.test/a', status: 'pass' },
        { url: 'https://x.test/b', status: 'fail' },
      ]),
      { ...check('afdocs', 'llms-valid', 'fail', [
        { url: 'https://x.test/a', status: 'fail' },
        { url: 'https://x.test/b', status: 'pass' },
        { url: 'https://x.test/c', status: 'pass' },
      ]), link: 'https://example.com/valid' },
    )];
    expect(row(runs).cells).toEqual({
      afdocs: {
        status: 'fail',
        message: 'llms-valid fail',
        link: 'https://example.com/valid',
        checkIds: ['llms-exists', 'llms-valid'],
        pages: [
          { url: 'https://x.test/a', status: 'fail' },
          { url: 'https://x.test/b', status: 'fail' },
          { url: 'https://x.test/c', status: 'pass' },
        ],
        testedPages: 3,
        failingPages: 2,
        mixed: false, // llms-txt is a page rule
      },
    });
  });

  it('counts a page once when two checks write its URL differently', () => {
    const { afdocs } = row([available(
      'afdocs',
      check('afdocs', 'llms-exists', 'pass', [
        { url: 'https://x.test/a', status: 'pass' }, { url: 'odd', status: 'pass' },
      ]),
      check('afdocs', 'llms-valid', 'fail', [
        { url: 'https://X.test/a/#top', status: 'fail' },
        { url: 'odd', status: 'warn' },
        { url: 'other', status: 'pass' },
      ]),
    )]).cells;

    expect(afdocs).toMatchObject({
      pages: [
        { url: 'https://x.test/a', status: 'fail' },
        { url: 'odd', status: 'warn' },
        { url: 'other', status: 'pass' },
      ],
      testedPages: 3,
      failingPages: 1,
    });
  });

  it('holds each check id once', () => {
    const { afdocs } = row([available(
      'afdocs',
      check('afdocs', 'llms-exists', 'pass'),
      check('afdocs', 'llms-valid', 'pass'),
      check('afdocs', 'llms-exists', 'warn'),
    )]).cells;

    expect(afdocs?.checkIds).toEqual(['llms-exists', 'llms-valid']);
  });

  it('keeps the first of the worst checks, and merges a repeated unmapped one', () => {
    const answers = (checkId: string): CheckResult[] => [
      { ...check('afdocs', checkId, 'warn'), message: 'first' },
      { ...check('afdocs', checkId, 'warn'), message: 'second' },
      check('afdocs', checkId, 'pass'),
    ];
    const result = report([
      available('afdocs', ...answers('llms-exists'), ...answers('brand-new')),
    ]);
    const merged = { status: 'warn', message: 'first' };
    expect(result.rows[1]!.cells.afdocs).toMatchObject(merged);
    expect(result.unmapped).toHaveLength(1);
    expect(result.unmapped[0]!.cells.afdocs).toMatchObject(merged);
  });

  const pages: PageStatus[] = [
    { url: 'https://x.test/a', status: 'pass' },
    { url: 'https://x.test/b', status: 'fail' },
  ];

  it('marks a site rule with differing pages as mixed', () => {
    const runs = [available('isitagentready', check('isitagentready', 'robotsTxt', 'fail', pages))];
    expect(row(runs, 'robots-txt').cells.isitagentready).toMatchObject({
      status: 'fail', mixed: true, testedPages: 2, failingPages: 1,
    });
  });

  it('does not mark a site rule with agreeing pages or none as mixed', () => {
    const runs = [
      available('isitagentready', check('isitagentready', 'robotsTxt', 'pass', [pages[0]!])),
      available('isagentready', check('isagentready', 'robots-txt', 'pass')),
    ];
    const { cells } = row(runs, 'robots-txt');
    expect(cells.isitagentready).toMatchObject({ mixed: false, testedPages: 1 });
    expect(cells.isagentready).toMatchObject({ mixed: false, testedPages: 0 });
  });
});

describe('consolidate: the report', () => {
  it('orders rows by category then catalog, with a row for a rule nothing ran', () => {
    const result = report([]);
    expect(result.rows.map((r) => r.ruleId)).toEqual(['robots-txt', 'llms-txt', 'markdown']);
    expect(result.rows[0]).toEqual({
      ruleId: 'robots-txt', title: 'robots-txt title', category: 'discovery', job: 'job',
      severity: 'medium', scope: 'site', verdict: 'skip', flag: null,
      references: ['https://example.com/robots-txt'], cells: {},
    });
  });

  it('carries the header fields', () => {
    const urls = ['https://x.test/', 'https://x.test/a'];
    const headline = { kind: 'level', level: 2, name: 'Level two' } as const;
    const result = report([
      { scanner: 'afdocs', available: true, scope: 'page-list', headline, checks: [], raw: [1] },
    ], urls);
    expect(result).toMatchObject({
      schemaVersion: 1,
      tool: { name: 'agentic-rollcall', version: '1.2.3' },
      generatedAt: '2026-01-02T03:04:05.000Z',
      target: { primary: 'https://x.test/', urls },
      scanners: [
        { scanner: 'afdocs', available: true, reason: null, scope: 'page-list', headline },
      ],
      raw: { afdocs: [1] },
    });
  });

  it("carries a scanner's own page count, and no field without one", () => {
    const { scanners } = report([
      { ...available('afdocs'), scopeCount: 50 } as ScannerRun, available('isagentready'),
    ]);
    expect(scanners[0]).toMatchObject({ scanner: 'afdocs', scopeCount: 50 });
    expect(scanners[1]).not.toHaveProperty('scopeCount');
    expect(scanners[1]).not.toHaveProperty('unanswered');
  });

  it('says which scanner returned an earlier scan', () => {
    const earlierScan = { at: '2026-01-02T02:00:00.000Z' };
    const { scanners } = report([
      { ...available('isagentready'), earlierScan } as ScannerRun, available('afdocs'),
    ]);
    expect(scanners[0]).toMatchObject({ scanner: 'isagentready', earlierScan });
    expect(scanners[1]).not.toHaveProperty('earlierScan');
  });

  it('keeps the URLs that did not answer', () => {
    const unanswered = [{ url: 'https://a.test/b', reason: 'HTTP 500' }];
    const { scanners } = report([{ ...available('isitagentready'), unanswered } as ScannerRun]);
    expect(scanners[0]).toMatchObject({ scanner: 'isitagentready', available: true, unanswered });
  });

  it('lists an unmapped check once, outside the rows and the tally', () => {
    const result = report([
      available(
        'afdocs',
        check('afdocs', 'beta', 'pass'),
        check('afdocs', 'zeta', 'fail'),
        check('afdocs', 'alpha', 'pass'),
      ),
      available(
        'isitagentready',
        check('isitagentready', 'new', 'skip', [{ url: 'https://x.test/a', status: 'skip' }]),
      ),
    ]);
    expect(result.unmapped.map((r) => r.ruleId))
      .toEqual(['isitagentready:new', 'afdocs:alpha', 'afdocs:beta', 'afdocs:zeta']);
    expect(result.unmapped[3]).toEqual({
      ruleId: 'afdocs:zeta', title: 'zeta', category: 'unmapped', severity: null, scope: null,
      verdict: 'fail', flag: null, references: [],
      cells: {
        afdocs: {
          status: 'fail', message: 'zeta fail', link: null, checkIds: ['zeta'],
          pages: [], testedPages: 0, failingPages: 0, mixed: false,
        },
      },
    });
    expect(result.unmapped[0]!.verdict).toBe('skip');
    expect(result.unmapped[0]).not.toHaveProperty('job');
    expect(result.rows.map((r) => r.ruleId)).toEqual(['robots-txt', 'llms-txt', 'markdown']);
    expect(result.tally).toEqual({ pass: 0, warn: 0, fail: 0, skip: 3, applicable: 0 });
  });

  it('reports an unavailable scanner with its reason and nothing else', () => {
    const result = report([
      { scanner: 'isagentready', available: false, reason: 'HTTP 503' },
      available('isitagentready', check('isitagentready', 'llmsTxt', 'pass')),
    ]);
    expect(result.scanners).toEqual([
      { scanner: 'isagentready', available: false, reason: 'HTTP 503', scope: null, headline: null },
      { scanner: 'isitagentready', available: true, reason: null, scope: 'site', headline: null },
    ]);
    expect(result.rows.flatMap((r) => Object.keys(r.cells))).toEqual(['isitagentready']);
    expect(Object.keys(result.raw)).toEqual(['isitagentready']);
  });

  it('tallies row verdicts', () => {
    const { tally } = report([available(
      'isitagentready',
      check('isitagentready', 'llmsTxt', 'pass'),
      check('isitagentready', 'robotsTxt', 'warn'),
      check('isitagentready', 'markdown', 'fail'),
      check('isitagentready', 'extra', 'fail'),
    )]);
    expect(tally).toEqual({ pass: 1, warn: 1, fail: 1, skip: 0, applicable: 3 });
  });

  it('throws when a scanner has two runs', () => {
    expect(() => report([available('afdocs'), available('afdocs')]))
      .toThrow("more than one run for scanner 'afdocs'");
  });
});

describe('catalogDrift', () => {
  it('lists unmapped checks, and stale ids of available scanners only', () => {
    const runs: ScannerRun[] = [
      available(
        'afdocs',
        check('afdocs', 'llms-exists', 'pass'),
        check('afdocs', 'markdown-negotiation', 'pass'),
        check('afdocs', 'brand-new', 'pass'),
      ),
      { scanner: 'isagentready', available: false, reason: 'down' },
    ];
    expect(catalogDrift(catalog, runs)).toEqual({
      unmapped: [{ scanner: 'afdocs', checkId: 'brand-new' }],
      stale: [{ scanner: 'afdocs', checkId: 'llms-valid', ruleId: 'llms-txt' }],
    });
  });
});

describe('the checks of an add-on', () => {
  it('are never stale, and give no scanner a mapped check', () => {
    const mapped = parseCatalog({
      ...catalog, rules: [rule('llms-txt', 'content', 'page', { ahrefs: ['some issue'] })],
    });
    const runs = [
      available('isitagentready'), available('isagentready'),
      available('afdocs', check('afdocs', 'some issue', 'pass')), available('rollcall'),
    ];
    const drift = { unmapped: [{ scanner: 'afdocs', checkId: 'some issue' }], stale: [] };
    expect(catalogDrift(mapped, runs)).toEqual(drift);
    expect(reportDrift(mapped, report(runs))).toEqual(drift);
  });
});

describe('reportDrift', () => {
  const written = (runs: ScannerRun[]) => JSON.parse(JSON.stringify(report(runs))) as Report;

  it('finds in a written report what catalogDrift finds in its runs', () => {
    const runs: ScannerRun[] = [
      available(
        'afdocs',
        check('afdocs', 'llms-exists', 'pass'),
        check('afdocs', 'markdown-negotiation', 'pass'),
        check('afdocs', 'brand-new', 'pass'),
      ),
      { scanner: 'isagentready', available: false, reason: 'down' },
    ];
    expect(reportDrift(catalog, written(runs))).toEqual(catalogDrift(catalog, runs));
  });

  it('reads the report against the catalog given, not the one that wrote it', () => {
    const renamed = parseCatalog({
      ...catalog,
      rules: [rule('llms-txt', 'content', 'page', { afdocs: ['llms-present'] })],
    });
    const runs = [available('afdocs', check('afdocs', 'llms-exists', 'pass'))];
    expect(reportDrift(renamed, written(runs))).toEqual({
      unmapped: [{ scanner: 'afdocs', checkId: 'llms-exists' }],
      stale: [{ scanner: 'afdocs', checkId: 'llms-present', ruleId: 'llms-txt' }],
    });
  });
});

describe('sameUrl', () => {
  it.each([
    ['https://X.test/a#h', 'https://x.test/a/', true],
    ['https://x.test', 'https://x.test/', true],
    ['https://x.test/a', 'https://x.test/A', false],
    ['https://x.test/a?p=1', 'https://x.test/a', false],
    ['http://x.test/a', 'https://x.test/a', false],
    ['not a url', 'not a url', false],
    ['https://x.test/', '/a', false],
  ])('%s and %s -> %s', (a, b, same) => {
    expect(sameUrl(a, b)).toBe(same);
  });
});

describe('consolidate: URLs', () => {
  it('throws on an empty list, which would leave no primary URL', () => {
    expect(() => report([], [])).toThrow('consolidate needs at least one URL');
  });
});

describe('consolidate: the own scanner', () => {
  const own: OwnRun = {
    run: ['llms-txt', 'robots-txt'],
    profiles: ['docs'],
    leftOut: 4,
    pages: 2,
    excluded: [{ rule: 'markdown', reason: 'On purpose.' }],
    notChecked: [{ rule: 'https', why: 'public' }],
    unusedExclusions: ['pricing-page'],
  };
  const pages: PageStatus[] = [
    { url: 'https://x.test/', status: 'pass' }, { url: 'https://x.test/a', status: 'fail' },
  ];
  const scan = available(
    'rollcall', check('rollcall', 'llms-txt', 'fail', pages), check('rollcall', 'robots-txt', 'pass'),
  );
  const consolidated = (runs: ScannerRun[], using = catalog) => consolidate({
    catalog: using, runs, urls: ['https://x.test/'], tool: { name: 't', version: '0' }, now: new Date(0), own,
  });

  it('gives a row to the rules it ran only, and counts no other', () => {
    const result = consolidated([scan]);
    expect(result.rows.map(({ ruleId, verdict }) => `${ruleId} ${verdict}`))
      .toEqual(['robots-txt pass', 'llms-txt fail']);
    expect(result.rows[1]!.cells).toEqual({
      rollcall: expect.objectContaining({ checkIds: ['llms-txt'], testedPages: 2, failingPages: 1 }),
    });
    expect(result.tally).toEqual({ pass: 1, warn: 0, fail: 1, skip: 0, applicable: 2 });
    expect(result.unmapped).toEqual([]);
  });

  it('writes what was asked of it to the report, without the ids of the rules it ran', () => {
    const { run: _run, ...rest } = own;
    expect(consolidated([scan]).own).toEqual({ mixed: false, ...rest });
  });

  it('keeps a row for every rule beside another scanner', () => {
    const result = consolidated([
      available('afdocs', check('afdocs', 'markdown-negotiation', 'warn'), check('afdocs', 'llms-exists', 'pass')), scan,
    ]);
    expect(result.own!.mixed).toBe(true);
    expect(result.rows.map(({ ruleId, verdict }) => `${ruleId} ${verdict}`))
      .toEqual(['robots-txt pass', 'llms-txt fail', 'markdown warn']);
    expect(Object.keys(result.rows[2]!.cells)).toEqual(['afdocs']);
    expect(result.tally).toMatchObject({ pass: 1, warn: 1, fail: 1 });
  });

  it('is mixed also when the other scanner was unavailable', () => {
    expect(consolidated([{ scanner: 'afdocs', available: false, reason: 'down' }, scan]).own!.mixed).toBe(true);
  });

  it('gives its rules a row without a verdict when it was unavailable', () => {
    const result = consolidated([{ scanner: 'rollcall', available: false, reason: 'no pages' }]);
    expect(result.rows.map(({ verdict }) => verdict)).toEqual(['skip', 'skip']);
    expect(result.scanners).toMatchObject([{ scanner: 'rollcall', available: false, reason: 'no pages' }]);
  });

  it('writes no own block without the own scanner', () => {
    expect(report([])).not.toHaveProperty('own');
  });

  // a rule may judge pages although a hosted scanner gives one answer for it
  it('calls differing pages mixed by what the own check judges, not by the scope', () => {
    const judging = parseCatalog({
      ...catalog,
      rules: [{ ...rule('llms-txt', 'content', 'site', { afdocs: ['llms-exists'] }), judges: 'page' }],
    });
    const { cells } = consolidated([available('afdocs', check('afdocs', 'llms-exists', 'fail', pages)), scan], judging).rows[0]!;
    expect(cells.afdocs!.mixed).toBe(true);
    expect(cells.rollcall!.mixed).toBe(false);
  });

  it('keeps why a page could not be checked', () => {
    const unread: PageStatus = { url: 'https://x.test/b', status: 'error', reason: 'the page answered 404' };
    const [, row] = consolidated([available('rollcall', check('rollcall', 'llms-txt', 'pass', [pages[0]!, unread]))]).rows;
    expect(row!.cells.rollcall!.pages).toEqual([pages[0], unread]);
  });

  it('never drifts from the catalog', () => {
    const runs = [available('rollcall', check('rollcall', 'llms-txt', 'pass'), check('rollcall', 'no-such-rule', 'fail'))];
    expect(catalogDrift(catalog, runs)).toEqual({ unmapped: [], stale: [] });
    expect(report(runs).unmapped).toEqual([]);
    expect(reportDrift(catalog, consolidated([scan]))).toEqual({ unmapped: [], stale: [] });
  });
});

describe('consolidate: add-ons', () => {
  const mapping = parseCatalog({
    ...catalog,
    rules: [
      rule('markdown', 'content', 'page', { ahrefs: ['no markdown', 'bad markdown'] }),
      rule('llms-txt', 'content', 'page', { ahrefs: ['no llms.txt'] }),
      rule('robots-txt', 'discovery', 'site', { ahrefs: ['no robots.txt'], afdocs: ['robots'] }),
    ],
  });
  const own: OwnRun = {
    run: ['robots-txt'], profiles: ['docs'], leftOut: 0, pages: 1,
    excluded: [{ rule: 'markdown', reason: 'On purpose.' }], notChecked: [], unusedExclusions: [],
  };
  const scan = available('rollcall', check('rollcall', 'robots-txt', 'pass'));
  const finding = (id: string, count = 1) => ({ id, message: id.toUpperCase(), level: 'Error', count, countField: 'crawled' });
  const found = (...ids: string[]): AddonResult => (
    { addon: 'ahrefs', available: true, asOf: 'as of then', findings: ids.map((id, at) => finding(id, at + 1)) });
  const consolidated = (addons?: AddonResult[]) => consolidate({
    catalog: mapping, runs: [scan], urls: ['https://x.test/'], own,
    tool: { name: 'agentic-rollcall', version: '1.2.3' }, now: new Date(0), ...(addons && { addons }),
  });

  it('joins each finding to its rule, also one that the run has no row for', () => {
    const result = consolidated([found('no robots.txt', 'no markdown', 'other')]);
    expect(result.addons).toEqual([{
      addon: 'ahrefs', available: true, reason: null, asOf: 'as of then', note: null,
      findings: [
        { ...finding('no markdown', 2), rule: 'markdown' },
        { ...finding('no robots.txt', 1), rule: 'robots-txt' },
        { ...finding('other', 3), rule: null },
      ],
    }]);
    expect(result.rows.map(({ ruleId }) => ruleId)).toEqual(['robots-txt']);
  });

  it('orders them by the rules of the catalog, then by id, and keeps the order of equal places', () => {
    const [{ findings }] = consolidated([
      found('zeta', 'robots', 'no robots.txt', 'Beta', 'bad markdown', 'alpha', 'no llms.txt', 'no markdown', 'bad markdown', 'alpha'),
    ]).addons as [AddonReport];
    expect(findings.map(({ id, count }) => `${id} ${count}`)).toEqual([
      'bad markdown 5', 'no markdown 8', 'bad markdown 9', 'no llms.txt 7', 'no robots.txt 3',
      'Beta 4', 'alpha 6', 'alpha 10', 'robots 2', 'zeta 1',
    ]);
  });

  it('changes nothing else of the report', () => {
    const { addons, ...rest } = consolidated([found('no robots.txt', 'other')]);
    expect(addons).toHaveLength(1);
    expect(rest).toEqual(consolidated());
  });

  it('says why one is unavailable', () => {
    expect(consolidated([{ addon: 'ahrefs', available: false, reason: 'no key' }]).addons)
      .toEqual([{ addon: 'ahrefs', available: false, reason: 'no key', asOf: null, note: null, findings: [] }]);
  });

  it('carries the note of an add-on', () => {
    const [block] = consolidated([{ addon: 'ahrefs', available: true, asOf: 'as of then', findings: [], note: 'a note' }]).addons!;
    expect(block).toMatchObject({ available: true, note: 'a note', findings: [] });
  });

  it('cuts the text of an add-on, after it is joined to its rule', () => {
    const long = 'x'.repeat(MESSAGE_CAP + 1);
    const cut = `${'x'.repeat(MESSAGE_CAP)}…`;
    const [{ findings }] = consolidated([{
      addon: 'ahrefs', available: true, asOf: 'as of then',
      findings: [{ id: long, message: long, level: long, count: 1, countField: 'n' }, { id: 'no markdown', message: long, level: null, count: 1, countField: 'n' }],
    }]).addons as [AddonReport];
    expect(findings).toEqual([
      { id: 'no markdown', message: cut, level: null, count: 1, countField: 'n', rule: 'markdown' },
      { id: cut, message: cut, level: cut, count: 1, countField: 'n', rule: null },
    ]);
  });

  it('writes no block when the config file names none', () => {
    expect(consolidated([])).not.toHaveProperty('addons');
    expect(consolidated()).not.toHaveProperty('addons');
    expect(report([])).not.toHaveProperty('addons');
  });
});
