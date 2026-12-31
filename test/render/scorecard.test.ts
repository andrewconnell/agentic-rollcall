import { micromark } from 'micromark';
import { gfmTable, gfmTableHtml } from 'micromark-extension-gfm-table';
import { describe, expect, it } from 'vitest';
import { applyAcceptList } from '../../src/accept.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { MESSAGE_CAP, plain, shorten } from '../../src/render/markdown.ts';
import {
  renderBrief, renderFailingPages, renderScorecard, renderSummary, SUMMARY_CAP_BYTES,
} from '../../src/render/scorecard.ts';
import type {
  CatalogRule, Cell, Detail, PageStatus, Report, Row, ScannerId, Status, Tally,
} from '../../src/types.ts';
import { JOBS, SOURCES } from '../stubs.ts';
import { addonReport, mixedReport, OWN_SITE, ownReport } from './report-fixture.ts';

function page(name: string, status: Status = 'fail'): PageStatus {
  return { url: `https://example.com/${name}`, status };
}

function found(status: Status, extra: Partial<Cell> = {}): Cell {
  const pages = extra.pages ?? [];
  return {
    status,
    message: status,
    link: null,
    checkIds: ['check'],
    pages,
    testedPages: pages.length,
    failingPages: pages.filter((item) => item.status === 'fail').length,
    mixed: false,
    ...extra,
  };
}

function row(ruleId: string, cells: Row['cells'], extra: Partial<Row> = {}): Row {
  return {
    ruleId,
    title: `${ruleId} title`,
    category: 'content',
    job: 'job',
    severity: 'medium',
    scope: 'page',
    verdict: 'pass',
    flag: null,
    references: [],
    cells,
    ...extra,
  };
}

const LEVEL = { kind: 'level', level: 3, name: 'Three' } as const;

function report(extra: Partial<Report> = {}): Report {
  return {
    schemaVersion: 1,
    tool: { name: 'agentic-rollcall', version: '0.0.0' },
    generatedAt: '2026-12-29T00:00:00.000Z',
    target: { primary: 'https://example.com/', urls: ['https://example.com/'] },
    scanners: [
      { scanner: 'isitagentready', available: true, reason: null, scope: 'url-list', headline: LEVEL },
      {
        scanner: 'isagentready', available: true, reason: null, scope: 'site',
        headline: { kind: 'score', score: 82, grade: 'B' },
      },
      { scanner: 'afdocs', available: true, reason: null, scope: 'page-list', headline: null },
    ],
    tally: { pass: 1, warn: 2, fail: 0, skip: 4, applicable: 3 },
    rows: [],
    unmapped: [],
    raw: {},
    ...extra,
  };
}

const FULL_REPORT = 'Full report: [report.html](report.html)';
const OPTIONS = { catalog: { jobs: JOBS, rules: [], sources: SOURCES }, fullReport: FULL_REPORT };
const ZERO: Tally = { pass: 0, warn: 0, fail: 0, skip: 0, applicable: 0 };

function render(
  extra: Partial<Report> = {},
  cap = 5,
  detail: Detail = {},
  rules: CatalogRule[] = [],
) {
  return renderScorecard(report(extra), {
    detail, failingPagesCap: cap, catalog: { jobs: JOBS, rules, sources: SOURCES }, fullReport: FULL_REPORT,
  });
}

// a catalog rule of which only the description matters
function goal(id: string, description: string): CatalogRule {
  return {
    id, title: id, description, category: 'content', job: 'job', severity: 'medium',
    scope: 'site', references: [], profiles: ['base'], reach: 'local', judges: 'site', checks: {},
  };
}

// The lines of one section, without its title: a collapsed one, or one
// under a `###` heading. The count in a title is left out of `title`.
function section(markdown: string, title: string): string[] {
  const collapsed = [...markdown.matchAll(
    /^<details><summary><b>(.*?)(?: \(\d+\))?<\/b><\/summary>\n\n([\s\S]*?)\n\n<\/details>$/gm,
  )].find((found) => found[1] === title)?.[2];
  const body = collapsed
    ?? markdown.split(`### ${title}\n`)[1]?.split(/\n(?:### |<details>)/)[0] ?? '';
  return body.split('\n').filter((line) => line !== '');
}

// the titles of the collapsed sections, with their counts
function titles(markdown: string): string[] {
  return [...markdown.matchAll(/<summary><b>(.*?)<\/b><\/summary>/g)].map((found) => found[1]!);
}

const failing = (id: string, extra: Partial<Row> = {}) =>
  row(id, { afdocs: found('fail') }, { verdict: 'fail', ...extra });

// one of everything
const FULL: Partial<Report> = {
  tally: { pass: 1, warn: 1, fail: 2, skip: 0, applicable: 4, accepted: 1 },
  rows: [
    failing('one', { severity: 'high' }),
    failing('two', {
      flag: 'disagreement',
      cells: { isagentready: found('pass'), afdocs: found('fail', { pages: [page('a'), page('b')] }) },
    }),
    row('three', { afdocs: found('warn', { pages: [page('a', 'warn')] }) }, { verdict: 'warn' }),
    failing('four', { accepted: { reason: 'On purpose.' } }),
    row('five', { afdocs: found('pass') }),
  ],
  unmapped: [row('afdocs:x', { afdocs: found('pass') }, { category: 'unmapped' })],
};
const FULL_DETAIL: Detail = { afdocs: [{ kind: 'note', text: 'text' }] };

describe('renderScorecard', () => {
  it('heads the page with the target, each scanner and the tally', () => {
    const lines = render().split('\n');

    expect(lines.slice(0, 5)).toEqual([
      '## No rule fails on https://example.com/', '',
      '🔴 0 fail · 🟡 2 warn · 🟢 1 pass · ⚪ 4 skipped', '',
      FULL_REPORT,
    ]);
    expect(lines).toContain(
      '- [IsItAgentReady](https://isitagentready.com/): Level 3 — Three (1 URL)',
    );
    expect(lines).toContain('- [IsAgentReady](https://isagentready.com/): B · 82 (site)');
    expect(lines).toContain('- [afdocs](https://afdocs.dev/): no score (pages)');
  });

  it.each([
    [{ fail: 2, applicable: 2 }, [failing('one'), failing('two')], '## 2 rules fail on https://example.com/, in 1 job'],
    [{ fail: 1, applicable: 1 }, [failing('one')], '## 1 rule fails on https://example.com/, in 1 job'],
    [{ fail: 0, applicable: 5 }, [], '## No rule fails on https://example.com/'],
    [{ fail: 0, applicable: 0 }, [], '## No rule was judged on https://example.com/'],
    // everything that was judged is accepted
    [{ fail: 0, applicable: 0, accepted: 1 }, [], '## No rule fails on https://example.com/'],
  ])('titles the scorecard by what fails (%o)', (tally, rows, title) => {
    expect(render({ tally: { ...ZERO, ...tally }, rows }).split('\n')[0]).toBe(title);
  });

  it('counts the jobs, and tables them by severity', () => {
    const jobs = [{ id: 'a', title: 'Do | a' }, { id: 'b', title: 'Do b' }, { id: 'c', title: 'Do c' }];
    const brief = renderBrief(report({
      tally: { ...ZERO, fail: 4, applicable: 4 },
      rows: [
        failing('1', { job: 'a', severity: 'low' }), failing('2', { job: 'b' }),
        failing('3', { job: 'c', severity: 'high' }), failing('4', { job: 'c' }),
      ],
    }), { ...OPTIONS, catalog: { jobs, rules: [], sources: SOURCES } });

    expect(brief.split('\n')[0]).toBe('## 4 rules fail on https://example.com/, in 3 jobs');
    expect(section(brief, 'Fix first')).toEqual([
      '| # | Job | Severity | Rules |',
      '| --- | --- | --- | --- |',
      '| 1 | Do c | 🔴 High | 2 |',
      '| 2 | Do b | 🟡 Medium | 1 |',
      '| 3 | Do \\| a | ⚪ Low | 1 |',
    ]);
  });

  it('tallies accepted rules only when there are some', () => {
    expect(render({ tally: { ...ZERO, accepted: 1 } })).toContain(' · ☑️ 1 accepted\n');
    expect(render()).not.toContain('accepted');
  });

  it('collapses everything below the jobs, each with its count', () => {
    expect(titles(render(FULL, 5, FULL_DETAIL))).toEqual([
      'Failing rules (2)', 'Warnings (1)', 'Accepted (1)', 'Scanners disagree (1)', 'All rules (5)',
      'Unmapped checks (1)', 'Pages to fix (2)', 'afdocs detail',
    ]);
  });

  it('puts the blank lines around a collapsed body that GitHub needs', () => {
    const markdown = render(FULL, 5, FULL_DETAIL);
    expect(markdown.match(/^<details><summary><b>[^\n]*<\/b><\/summary>\n\n(?!\n)/gm)).toHaveLength(8);
    expect(markdown.match(/[^\n]\n\n<\/details>\n/g)).toHaveLength(8);
  });

  it('keeps scanner text from closing a collapsed section', () => {
    const hostile = '</details><h1>x';
    const markdown = render({ rows: [failing('one', { cells: { afdocs: found('fail', { message: hostile }) } })] });
    expect(markdown).toContain('&lt;/details&gt;&lt;h1&gt;x');
    expect(markdown.match(/<details>/g)).toHaveLength(markdown.match(/<\/details>/g)!.length);
  });

  it('prints a brief with no HTML in it, which is the top of the scorecard', () => {
    const brief = renderBrief(report(FULL), OPTIONS);
    expect(brief).not.toMatch(/<[a-z/]/i);
    expect(brief.endsWith('| 1 | Do the job | 🔴 High | 2 |\n')).toBe(true);
    expect(render(FULL).startsWith(`${brief}\n<details>`)).toBe(true);
  });

  it('counts the URLs and the most pages a page list covered', () => {
    const urls = ['https://example.com/', 'https://example.com/a'];
    const pages = [page('a'), page('b'), page('c')];
    const markdown = render({
      target: { primary: urls[0]!, urls },
      rows: [
        row('one', { afdocs: found('fail', { pages }) }),
        row('other', { isagentready: found('pass') }),
      ],
      unmapped: [row('afdocs:two', { afdocs: found('pass', { pages: [page('a', 'pass')] }) })],
    });

    expect(markdown).toContain('Level 3 — Three (first URL; 2 URLs scanned)');
    expect(markdown).toContain('no score (3 pages)');
  });

  it('claims no level for the first URL when the scanner gave none', () => {
    const urls = ['https://example.com/', 'https://example.com/a'];
    const [first] = report().scanners;
    const markdown = render({
      target: { primary: urls[0]!, urls }, scanners: [{ ...first!, headline: null }],
    });

    expect(markdown).toContain('no score (2 URLs)');
  });

  it('says how many URLs answered when some did not', () => {
    const urls = ['https://example.com/', 'https://example.com/a', 'https://example.com/b'];
    const partly = {
      ...report().scanners[0]!, scopeCount: 2, unanswered: [{ url: urls[1]!, reason: 'HTTP 500' }],
    };
    const markdown = (headline: Report['scanners'][number]['headline']) =>
      render({ target: { primary: urls[0]!, urls }, scanners: [{ ...partly, headline }] });

    expect(markdown(LEVEL)).toContain('Level 3 — Three (first URL; 2 of 3 URLs scanned)');
    expect(markdown(null)).toContain('no score (2 of 3 URLs)');
  });

  it('says so when the URL that did not answer is the first one', () => {
    const urls = ['https://example.com/', 'https://example.com/a'];
    const scanners = [{
      ...report().scanners[0]!,
      headline: null,
      scopeCount: 1,
      unanswered: [{ url: urls[0]!, reason: 'HTTP 500' }],
    }];
    const line = '- [IsItAgentReady](https://isitagentready.com/): '
      + 'no score; the first URL did not answer (1 of 2 URLs)';
    const whole = render({ target: { primary: urls[0]!, urls }, scanners });

    expect(whole.split('\n')).toContain(line);
    expect(whole).not.toContain('no score (1 of 2 URLs)');
  });

  it('lists the URLs that did not answer above the rest of the detail', () => {
    const unanswered = [
      { url: 'https://example.com/a', reason: 'HTTP 500' },
      { url: 'https://example.com/b', reason: '<b>[x](https://evil.test)\nnow' },
    ];
    const scanners = [{ ...report().scanners[0]!, scopeCount: 1, unanswered }];
    const list = [
      '#### URLs that did not answer',
      '- [https://example.com/a](https://example.com/a): HTTP 500',
      '- [https://example.com/b](https://example.com/b): &lt;b&gt;\\[x\\](https://evil.test) now',
    ];

    expect(section(render({ scanners }, 5, { isitagentready: [{ kind: 'note', text: 'text' }] }), 'isitagentready detail'))
      .toEqual([...list, 'text']);
    expect(section(render({ scanners }), 'isitagentready detail')).toEqual(list);
  });

  it("gives the scanner's own page count, whatever its cells list", () => {
    const afdocs = { ...report().scanners[2]!, scopeCount: 50 };
    const rows = (pages: PageStatus[]) => [row('one', { afdocs: found('pass', { pages }) })];

    expect(render({ scanners: [afdocs], rows: rows([]) })).toContain('no score (50 pages)');
    expect(render({ scanners: [afdocs], rows: rows([page('a', 'pass')]) }))
      .toContain('no score (50 pages)');
  });

  it('says when a result is from an earlier scan', () => {
    const line = (at: string | null) => render({
      scanners: [{ ...report().scanners[1]!, earlierScan: { at } }],
    }).split('\n').find((text) => text.startsWith('- [IsAgentReady]'));

    expect(line('2026-12-30T09:54:52.427Z'))
      .toMatch(/ \(site\)\. \*\*Not a new scan:\*\* the result is from 2026-12-30 09:54 UTC\.$/);
    expect(line(null)).toMatch(/ \*\*Not a new scan:\*\* the result is from an unknown time\.$/);
    expect(render()).not.toContain('Not a new scan');
  });

  it('gives an unavailable scanner a reason and an empty column', () => {
    const markdown = render({
      scanners: [{
        scanner: 'isagentready', available: false, reason: 'rate <limited>\nnow',
        scope: null, headline: null,
      }],
      rows: [row('one', { afdocs: found('pass') }), row('two', { isitagentready: found('warn') })],
    });

    expect(markdown).toContain(
      '- [IsAgentReady](https://isagentready.com/): unavailable: rate &lt;limited&gt; now',
    );
    expect(section(markdown, 'All rules').slice(3)).toEqual([
      '| content | one title |  |  | 🟢 |',
      '|  | two title | 🟡 |  |  |',
    ]);
  });

  it('shows each status, the failing page count and the difference mark', () => {
    const two = [page('a'), page('b', 'pass')];
    const markdown = render({
      rows: [
        row('one', {
          isitagentready: found('skip'),
          isagentready: found('error'),
          afdocs: found('fail', { pages: two }),
        }, { flag: 'scope-difference', category: 'access' }),
        row('two', {
          isitagentready: found('fail', { pages: two, mixed: true }),
          isagentready: found('pass'),
          afdocs: found('fail', { pages: [page('a')] }),
        }),
      ],
    });

    expect(section(markdown, 'All rules').slice(1)).toEqual([
      '| Category | Rule | isitagentready | isagentready | afdocs |',
      '| --- | --- | --- | --- | --- |',
      '| access | one title | ⚪ | ⚫ | 🔴 (1/2 pages) † |',
      '| content | two title | 🔴 (1/2 pages) † | 🟢 | 🔴 |',
    ]);
  });

  it('explains every mark in one line above the table, and nowhere else', () => {
    const markdown = render({ rows: [row('one', { afdocs: found('pass') })] });
    const [legend, header] = section(markdown, 'All rules');

    for (const mark of ['🟢 pass', '🟡 warn', '🔴 fail', '⚪ skip', '⚫ error', 'empty cell', '(n/m pages)', '†']) {
      expect(legend).toContain(mark);
    }
    expect(header).toMatch(/^\| Category /);
    expect(markdown.split('†')).toHaveLength(2);
    expect(legend).toContain("Each dot is the scanner's own verdict");
    expect(legend).toContain('a passing rule can still have failing pages');
  });

  it('puts the failures first, the most severe first, with their links', () => {
    const fail = (id: string, severity: Row['severity']) =>
      row(id, { afdocs: found('fail') }, { verdict: 'fail', severity });
    const markdown = render({
      rows: [
        fail('none', null),
        fail('low', 'low'),
        fail('medium', 'medium'),
        row('fine', { afdocs: found('pass') }),
        row('high', {
          isitagentready: found('fail', { link: 'javascript:alert(1)' }),
          isagentready: found('fail', { link: 'https://example.com/check' }),
          afdocs: found('pass', { link: 'https://example.com/passed' }),
        }, {
          verdict: 'fail', severity: 'high',
          references: ['https://example.com/spec', 'https://example.com/check'],
        }),
      ],
    }, 5, {}, [goal('high', 'Agents can <read>\n[it](https://evil.test).')]);

    expect(section(markdown, 'Failing rules')).toEqual([
      '#### Do the job',
      '- 🔴 **Failing: high title** (high)',
      '  - Goal: Agents can &lt;read&gt; \\[it\\](https://evil.test).',
      '  - isitagentready: fail',
      '  - isagentready: fail',
      '  - Links: [IsAgentReady](https://example.com/check), [reference](https://example.com/spec)',
      '- 🔴 **Failing: medium title** (medium)',
      '  - afdocs: fail',
      '- 🔴 **Failing: low title** (low)',
      '  - afdocs: fail',
      '- 🔴 **Failing: none title**',
      '  - afdocs: fail',
    ]);
  });

  it('links the failing scanners in the order of the columns', () => {
    const markdown = render({
      rows: [row('one', {
        afdocs: found('fail', { link: 'https://example.com/c' }),
        isagentready: found('warn', { link: 'https://example.com/b' }),
        isitagentready: found('fail', { link: 'https://example.com/a' }),
      }, { verdict: 'fail' })],
    });

    expect(section(markdown, 'Failing rules').at(-1))
      .toBe('  - Links: [IsItAgentReady](https://example.com/a), [afdocs](https://example.com/c)');
  });

  it('says what each warning is about, after the failures', () => {
    const markdown = render({
      rows: [
        row('low', { afdocs: found('warn') }, { verdict: 'warn', severity: 'low' }),
        row('bad', { afdocs: found('fail') }, { verdict: 'fail' }),
        row('high', {
          isitagentready: found('pass', { message: 'fine', link: 'https://example.com/passed' }),
          isagentready: found('warn', { message: '<some> of it', link: 'https://example.com/b' }),
          afdocs: found('warn', {
            message: '2 of 3 pages', pages: [page('a', 'warn'), page('b', 'warn'), page('c', 'pass')],
          }),
        }, { verdict: 'warn', severity: 'high', references: ['https://example.com/spec'] }),
      ],
    }, 5, {}, [goal('high', 'The goal.')]);

    expect(titles(markdown).slice(0, 2)).toEqual(['Failing rules (1)', 'Warnings (2)']);
    expect(section(markdown, 'Warnings')).toEqual([
      '- 🟡 **Warning: high title** (high)',
      '  - Goal: The goal.',
      '  - isagentready: &lt;some&gt; of it',
      '  - afdocs (2/3 pages warn): 2 of 3 pages',
      '  - Links: [IsAgentReady](https://example.com/b)',
      '- 🟡 **Warning: low title** (low)',
      '  - afdocs: warn',
    ]);
  });

  it('counts the pages that fail and those that warn under a warning', () => {
    const at = (pages: PageStatus[]) =>
      row('one', { afdocs: found('warn', { pages }) }, { verdict: 'warn' });
    const warnings = (pages: PageStatus[]) =>
      section(render({ rows: [at(pages)] }), 'Warnings')[1];

    expect(warnings([page('a'), page('b', 'warn'), page('c', 'pass')]))
      .toBe('  - afdocs (1/3 pages fail, 1/3 pages warn): warn');
    expect(warnings([page('a'), page('b', 'pass')])).toBe('  - afdocs (1/2 pages fail): warn');
    expect(warnings([page('a')])).toBe('  - afdocs: warn');
    expect(warnings([page('a', 'pass'), page('b', 'pass')])).toBe('  - afdocs: warn');
  });

  it('says what each failing scanner found, under the rule', () => {
    const markdown = render({
      rows: [row('one', {
        // out of column order on purpose
        afdocs: found('fail', {
          message: '[click](https://evil.test)',
          pages: [page('a'), page('b', 'pass')],
        }),
        isagentready: found('warn', { message: 'only a warning' }),
        isitagentready: found('fail', { message: 'no <file>\nfound', pages: [page('a')] }),
      }, { verdict: 'fail' }), row('two', {
        afdocs: found('fail', { message: '' }),
      }, { verdict: 'fail' })],
    });

    expect(section(markdown, 'Failing rules')).toEqual([
      '#### Do the job',
      '- 🔴 **Failing: one title** (medium)',
      '  - isitagentready: no &lt;file&gt; found',
      '  - afdocs (1/2 pages): \\[click\\](https://evil.test)',
      '- 🔴 **Failing: two title** (medium)',
      '  - afdocs',
    ]);
    expect(section(markdown, 'All rules').join('\n')).not.toContain('found');
  });

  it('lets no message open a link or image in a table', () => {
    const markdown = render({
      rows: [row('one', {
        isitagentready: found('pass', { message: '![x](https://evil.test/a.png)' }),
        afdocs: found('fail', { message: '[click](https://evil.test)' }),
      }, { flag: 'disagreement' })],
    });

    expect(section(markdown, 'Scanners disagree').slice(2)).toEqual([
      '| one title | isitagentready | 🟢 | !\\[x\\](https://evil.test/a.png) |',
      '|  | afdocs | 🔴 | \\[click\\](https://evil.test) |',
    ]);
  });

  it('shows what each scanner said where they disagree', () => {
    const markdown = render({
      rows: [row('one', {
        isitagentready: found('pass', { message: 'a | b\nc' }),
        afdocs: found('fail', { message: '<script>x</script>' }),
      }, { flag: 'disagreement' })],
    });

    expect(section(markdown, 'Scanners disagree')).toEqual([
      '| Rule | Scanner | Result | Message |',
      '| --- | --- | --- | --- |',
      '| one title | isitagentready | 🟢 | a \\| b c |',
      '|  | afdocs | 🔴 | &lt;script&gt;x&lt;/script&gt; |',
    ]);
    expect(markdown).not.toContain('<script>');
  });

  it('leaves out the sections that have nothing', () => {
    const markdown = render({ rows: [row('one', { afdocs: found('pass') })] });

    expect(titles(markdown)).toEqual(['All rules (1)']);
    expect(markdown).not.toContain('Fix first');
    expect(titles(render())).toEqual([]);
  });

  it('tables the unmapped checks and escapes their names', () => {
    const markdown = render({
      unmapped: [
        row('afdocs:a', { afdocs: found('warn') }, { title: '<a>|b', category: 'unmapped' }),
        row('afdocs:c', { afdocs: found('pass') }, { title: 'c', category: 'unmapped' }),
      ],
    });

    expect(section(markdown, 'Unmapped checks')).toEqual([
      '| Category | Rule | isitagentready | isagentready | afdocs |',
      '| --- | --- | --- | --- | --- |',
      '| unmapped | &lt;a&gt;\\|b |  |  | 🟡 |',
      '|  | c |  |  | 🟢 |',
    ]);
  });

  it('adds each non-empty detail under its scanner', () => {
    const markdown = render({}, 5, {
      afdocs: [{ kind: 'table', heading: 'Score by section', columns: ['A'], rows: [['b']] }],
      isagentready: [],
      isitagentready: [{ kind: 'note', text: 'first' }],
    });

    expect(titles(markdown)).toEqual(['isitagentready detail', 'afdocs detail']);
    expect(section(markdown, 'isitagentready detail')).toEqual(['first']);
    expect(section(markdown, 'afdocs detail')).toEqual(['#### Score by section', '| A |', '| --- |', '| b |']);
  });
});

const PAGES: Partial<Report> = {
  rows: [row('one', {
    isitagentready: found('warn', { pages: [page('a', 'warn'), page('b', 'pass')] }),
    afdocs: found('fail', {
      pages: [page('a'), page('c', 'warn'), page('d'), page('e', 'skip')],
    }),
  })],
  unmapped: [row('afdocs:<x>', {
    afdocs: found('fail', { pages: [{ url: 'javascript:<y>', status: 'fail' }] }),
  }, { title: '<x>' })],
};

describe('pages to fix', () => {
  it('lists up to the cap in the scorecard, failures first', () => {
    expect(section(render(PAGES, 2), 'Pages to fix')).toEqual([
      '#### one title',
      '- 🔴 [https://example.com/a](https://example.com/a) (isitagentready, afdocs)',
      '- 🔴 [https://example.com/d](https://example.com/d) (afdocs)',
      '- and 1 more',
      '#### &lt;x&gt;',
      '- 🔴 javascript:&lt;y&gt; (afdocs)',
    ]);
  });

  it('lists the failing pages of a rule that passes, which is nothing to fix first', () => {
    const markdown = render({
      rows: [row('one', { afdocs: found('pass', { pages: [page('a'), page('b', 'pass')] }) })],
    });

    expect(section(markdown, 'All rules').at(-1)).toBe('| content | one title |  |  | 🟢 (1/2 pages) |');
    expect(section(markdown, 'Pages to fix')).toEqual([
      '#### one title', '- 🔴 [https://example.com/a](https://example.com/a) (afdocs)',
    ]);
    expect(markdown).not.toContain('Fix first');
    expect(titles(markdown)).toEqual(['All rules (1)', 'Pages to fix (1)']);
  });

  it('lists a page once when two scanners write its URL differently', () => {
    const at = (url: string, status: Status) => ({ pages: [{ url, status }] });
    const markdown = render({
      rows: [row('one', {
        isitagentready: found('warn', at('https://example.com/a', 'warn')),
        afdocs: found('fail', at('https://Example.com/a/#top', 'fail')),
      })],
    });

    expect(section(markdown, 'Pages to fix')).toEqual([
      '#### one title',
      '- 🔴 [https://example.com/a](https://example.com/a) (isitagentready, afdocs)',
    ]);
  });

  it('lists them all in the separate file', () => {
    const markdown = renderFailingPages(report(PAGES));

    expect(markdown.startsWith('## Pages to fix: https://example.com/\n\n### one title\n')).toBe(true);
    expect(markdown).toContain('- 🟡 [https://example.com/c](https://example.com/c) (afdocs)');
    expect(markdown).not.toContain('more');
    expect(markdown).not.toContain('/b');
    expect(markdown.endsWith('(afdocs)\n')).toBe(true);
  });

  it('says so when no page failed', () => {
    expect(renderFailingPages(report())).toBe(
      '## Pages to fix: https://example.com/\n\nNo failing or warning pages.\n',
    );
  });
});

describe('long scanner text', () => {
  it('cuts every message a scanner gives', () => {
    const long = '<'.repeat(MESSAGE_CAP + 1);
    const cut = `${'&lt;'.repeat(MESSAGE_CAP)}…`;
    const url = 'https://example.com/a';
    const [first, second, third] = report().scanners;
    const markdown = render({
      scanners: [
        {
          ...first!, headline: { kind: 'level', level: 1, name: long },
          unanswered: [{ url, reason: long }],
        },
        { ...second!, headline: { kind: 'score', score: 1, grade: long } },
        { ...third!, available: false, reason: long },
      ],
      rows: [
        row('one', { afdocs: found('fail', { message: long }) }, { verdict: 'fail', flag: 'disagreement' }),
        row('two', { afdocs: found('warn', { message: long }) }, { verdict: 'warn' }),
      ],
    });

    // name, grade, two reasons, failure, warning, disagreement
    expect(markdown.split(cut)).toHaveLength(8);
    expect(markdown).not.toContain('&lt;'.repeat(MESSAGE_CAP + 1));
  });
});

describe('renderSummary', () => {
  const PATH = 'out/scorecard.md';
  const NOTE = '\n\nThis scorecard is shortened, because the full one is too long for a job summary. '
    + 'The full scorecard is in the output file ';
  const OPTIONS_FOR = { ...OPTIONS, failingPagesCap: 5, path: PATH };
  // one detail table with these texts, a row each
  const table = (texts: string[]): Detail => ({
    afdocs: [{ kind: 'table', heading: 'T', columns: ['Text'], rows: texts.map((text) => [text]) }],
  });
  const LONG = table(Array<string>(1100).fill('x'.repeat(MESSAGE_CAP)));

  it('is the scorecard itself up to the last byte that fits', () => {
    const texts = Array<string>(999).fill('x'.repeat(900));
    const size = (last: number) => Buffer.byteLength(render(FULL, 5, table([...texts, ...LAST(last)])));
    // 100 rows whose lengths fill what is left
    const LAST = (total: number) => Array.from(
      { length: 200 }, (_, index) => 'y'.repeat(Math.floor(total / 200) + Number(index < total % 200)),
    );
    const room = SUMMARY_CAP_BYTES - size(200) + 200;
    const summary = (total: number) => {
      const detail = table([...texts, ...LAST(total)]);
      return [renderSummary(report(FULL), { ...OPTIONS_FOR, detail }), render(FULL, 5, detail)];
    };

    const [fits, whole] = summary(room);
    expect(Buffer.byteLength(whole!)).toBe(SUMMARY_CAP_BYTES);
    expect(fits === whole).toBe(true);
    expect(summary(room + 1)[0]).toContain(NOTE);
  });

  it('counts bytes, not characters', () => {
    const detail = table(Array<string>(700).fill('🔴'.repeat(MESSAGE_CAP / 2)));
    expect(render({}, 5, detail).length).toBeLessThan(SUMMARY_CAP_BYTES);
    expect(renderSummary(report(), { ...OPTIONS_FOR, detail })).toContain(NOTE);
  });

  it('still says that the first URL did not answer', () => {
    const urls = ['https://example.com/', 'https://example.com/a'];
    const summary = renderSummary(report({
      target: { primary: urls[0]!, urls },
      scanners: [{
        ...report().scanners[0]!,
        headline: null,
        scopeCount: 1,
        unanswered: [{ url: urls[0]!, reason: 'HTTP 500' }],
      }],
    }), { ...OPTIONS_FOR, detail: LONG });

    expect(summary).toContain('no score; the first URL did not answer (1 of 2 URLs)');
    expect(summary).not.toContain('URLs that did not answer');
  });

  it('is the brief and where the scorecard is when that is too long', () => {
    const plain = { ...FULL, rows: FULL.rows!.filter((found) => found.accepted === undefined) };
    const summary = renderSummary(report(plain), { ...OPTIONS_FOR, detail: LONG, path: 'out/[x](y).md' });

    expect(summary).toBe(`${renderBrief(report(plain), OPTIONS).trimEnd()}${NOTE}out/\\[x\\](y).md.\n`);
  });

  it('stays under the limit when the failures alone pass it', () => {
    const message = '🔴'.repeat(MESSAGE_CAP);
    const rows = Array.from({ length: 1000 }, (_, index) =>
      row(`r${index}`, { afdocs: found('fail', { message }) }, { verdict: 'fail' }));
    const summary = renderSummary(
      report({ rows, tally: { ...ZERO, fail: 1000, applicable: 1000 } }), { ...OPTIONS_FOR, detail: {} },
    );

    expect(Buffer.byteLength(summary)).toBeLessThanOrEqual(SUMMARY_CAP_BYTES);
    expect(summary).toContain('| 1 | Do the job | 🟡 Medium | 1000 |');
    expect(summary).toContain(`The full scorecard is in the output file ${PATH}.`);
  });
});

describe('accepted rules', () => {
  const RULES = [goal('bad', 'The site does the thing.')];
  const REASON = { reason: 'On purpose.' };
  const bad = (extra: Partial<Row> = {}) => row('bad', {
    isagentready: found('fail', { message: 'Blocked: Amazonbot.', link: 'https://isagentready.com/bad' }),
    afdocs: found('pass'),
  }, { verdict: 'fail', severity: 'high', references: ['https://example.com/spec'], accepted: REASON, ...extra });
  const tally = { ...ZERO, pass: 1, applicable: 1, accepted: 1 };
  const acceptList = { unused: [], unmatchedPins: [] };
  const accepting = (rows: Row[], extra: Partial<Report> = {}) =>
    render({ rows, tally, acceptList, ...extra }, 5, {}, RULES);
  const titleLines = (markdown: string) => markdown.split('\n').filter((line) => line.startsWith('| content |'));

  it('moves an accepted failure from "Fix first" to "Accepted", with its reason and message', () => {
    const markdown = accepting([bad()]);

    expect(markdown).not.toContain('Fix first');
    expect(titles(markdown)).toEqual(['Accepted (1)', 'All rules (1)']);
    expect(section(markdown, 'Accepted')).toEqual([
      '- ☑️ **bad title** (high)',
      '  - Reason: On purpose.',
      '  - IsAgentReady 🔴: Blocked: Amazonbot.',
      '  - Links: [IsAgentReady](https://isagentready.com/bad), [reference](https://example.com/spec)',
    ]);
    expect(markdown).toContain('🔴 0 fail · 🟡 0 warn · 🟢 1 pass · ⚪ 0 skipped · ☑️ 1 accepted\n');
    expect(titleLines(markdown)).toEqual(['| content | bad title ☑️ |  | 🔴 | 🟢 |']);
    expect(section(markdown, 'All rules')[0]).toMatch(/☑️ accepted by the site owner \(not counted\)\.$/);
  });

  it('moves an accepted warning out of "Warnings", with its page counts', () => {
    const pages = [page('a', 'warn'), page('b', 'pass')];
    const markdown = accepting([row('odd', {
      isitagentready: found('warn', { message: '' }),
      afdocs: found('warn', { pages }),
    }, { verdict: 'warn', accepted: REASON })]);

    expect(titles(markdown)[0]).toBe('Accepted (1)');
    expect(section(markdown, 'Accepted')).toEqual([
      '- ☑️ **odd title** (medium)',
      '  - Reason: On purpose.',
      '  - IsItAgentReady 🟡',
      '  - afdocs 🟡 (1/2 pages warn): warn',
    ]);
  });

  it('counts the failing pages of an accepted failure and keeps them under "Pages to fix"', () => {
    const pages = [page('a'), page('b', 'pass')];
    const markdown = accepting([row('bad', { afdocs: found('fail', { pages }) }, { verdict: 'fail', accepted: REASON })]);

    expect(section(markdown, 'Accepted')).toContain('  - afdocs 🔴 (1/2 pages): fail');
    expect(markdown).toContain('#### bad title');
  });

  it('puts the most severe first, between the warnings and the disagreements', () => {
    const markdown = accepting([
      bad({ accepted: undefined, ruleId: 'still', title: 'still title' }),
      row('odd', { afdocs: found('warn') }, { verdict: 'warn' }),
      row('minor', { afdocs: found('fail') }, { verdict: 'fail', severity: 'low', accepted: REASON }),
      bad({ flag: 'disagreement' }),
    ]);

    expect(titles(markdown).slice(0, 4))
      .toEqual(['Failing rules (1)', 'Warnings (1)', 'Accepted (2)', 'Scanners disagree (1)']);
    expect(section(markdown, 'Accepted').filter((line) => line.startsWith('- '))).toEqual([
      '- ☑️ **bad title** (high)', '- ☑️ **minor title** (low)',
    ]);
    expect(section(markdown, 'Scanners disagree')).toContain('| bad title | isagentready | 🔴 | Blocked: Amazonbot. |');
  });

  it('says nothing of acceptance when nothing is accepted or unused', () => {
    const markdown = accepting([bad({ accepted: undefined })], { tally: { ...tally, accepted: 0 } });

    expect(markdown).not.toContain('<b>Accepted');
    expect(markdown).not.toContain('☑️');
  });

  it('lists the entries not needed, by whether the rule passes or was not judged', () => {
    const rows = [row('fine', {}), row('idle', {}, { verdict: 'skip' })];
    const markdown = accepting(rows, {
      tally: { ...tally, accepted: 0 }, acceptList: { unused: ['idle', 'fine'], unmatchedPins: [] },
    });

    expect(titles(markdown)[0]).toBe('Accepted (0)');
    expect(section(markdown, 'Accepted')).toEqual([
      'Not needed this run:',
      '- idle title was not judged this run, so its entry was not used.',
      '- fine title passes now. If it keeps passing, remove it from the accept file.',
    ]);
  });

  it('keeps the list of entries not needed out of the last accepted entry', () => {
    const markdown = accepting([bad(), row('fine', {})], { acceptList: { unused: ['fine'], unmatchedPins: [] } });

    expect(markdown).toContain('(https://example.com/spec)\n\nNot needed this run:\n- fine title');
  });

  it.each<['fail' | 'warn', string]>([['fail', 'Failing rules'], ['warn', 'Warnings']])(
    'keeps a %s rule with a broken pin under "%s", with what was pinned and what is said now',
    (status, title) => {
      const markdown = accepting([row('bad', { afdocs: found(status, { message: 'New cause.' }) }, { verdict: status })], {
        acceptList: {
          unused: [],
          unmatchedPins: [
            { rule: 'bad', scanner: 'afdocs', pinned: ['Old cause.'], current: 'New cause.' },
            { rule: 'other', scanner: 'afdocs', pinned: ['Not here.'], current: 'Nor here.' },
          ],
        },
      });

      expect(section(markdown, title).slice(-4)).toEqual([
        `  - afdocs: New cause.`,
        '  - In the accept file, but afdocs says something that is not pinned.',
        '    - Pinned: Old cause.',
        '    - Now: New cause.',
      ]);
      expect(markdown).not.toContain('Not here.');
    },
  );

  it('shows every message that is not pinned, under one list of those that are', () => {
    const broken = (scanner: ScannerId, pinned: string[], current: string) => ({ rule: 'bad', scanner, pinned, current });
    const markdown = accepting([row('bad', {}, { verdict: 'fail' })], {
      acceptList: {
        unused: [],
        unmatchedPins: [
          broken('isitagentready', [], 'First.'), broken('isitagentready', [], 'Second.'),
          broken('afdocs', ['One.', 'Two.'], 'Three.'), broken('afdocs', ['One.', 'Two.'], 'Four.'),
        ],
      },
    });

    expect(section(markdown, 'Failing rules').slice(3)).toEqual([
      '  - In the accept file, but the pin does not cover isitagentready.',
      '    - Now: First.',
      '    - Now: Second.',
      '  - In the accept file, but afdocs says something that is not pinned.',
      '    - Pinned: One.',
      '    - Pinned: Two.',
      '    - Now: Three.',
      '    - Now: Four.',
    ]);
  });

  it('shows every message of a scanner on an accepted rule', () => {
    const pages = [page('a'), page('b')];
    const markdown = accepting([row('bad', { isitagentready: found('fail', { pages, message: 'One.' }), afdocs: found('fail') }, {
      verdict: 'fail',
      accepted: { ...REASON, messages: { isitagentready: ['One.', '', HOSTILE], afdocs: ['Alone.'] } },
    })]);

    expect(section(markdown, 'Accepted').slice(2)).toEqual([
      '  - IsItAgentReady 🔴 (2/2 pages):',
      '    - One.',
      '    - (no message)',
      `    - ${ESCAPED}`,
      '  - afdocs 🔴: Alone.',
    ]);
  });

  it('says that a pin does not cover a scanner it does not name', () => {
    const markdown = accepting([bad({ accepted: undefined, references: [] })], {
      acceptList: { unused: [], unmatchedPins: [{ rule: 'bad', scanner: 'isagentready', pinned: [], current: 'Now this.' }] },
    });

    expect(section(markdown, 'Failing rules').slice(4, 6)).toEqual([
      '  - In the accept file, but the pin does not cover isagentready.',
      '    - Now: Now this.',
    ]);
    expect(markdown).not.toContain('Pinned:');
  });

  it('says so when a scanner gave no message to show beside a pin', () => {
    const markdown = accepting([row('bad', {}, { verdict: 'fail' })], {
      acceptList: { unused: [], unmatchedPins: [{ rule: 'bad', scanner: 'afdocs', pinned: ['Old cause.'], current: '' }] },
    });

    expect(markdown.split('\n')).toContain('    - Now: (no message)');
  });

  const HOSTILE = '![x](https://evil.test/a.png) | a\nb ##[error]z <b>';
  const ESCAPED = '!\\[x\\](https://evil.test/a.png) \\| a b ##\\[error\\]z &lt;b&gt;';

  it('escapes a reason', () => {
    const markdown = accepting([bad({ accepted: { reason: HOSTILE } })]);

    expect(markdown.split('\n')).toContain(`  - Reason: ${ESCAPED}`);
    expect(markdown).not.toContain('##[');
    expect(markdown).not.toContain('z <b>');
  });

  it('escapes a pinned and a current message', () => {
    const markdown = accepting([row('bad', {}, { verdict: 'fail' })], {
      acceptList: { unused: [], unmatchedPins: [{ rule: 'bad', scanner: 'afdocs', pinned: [HOSTILE], current: HOSTILE }] },
    });

    expect(markdown.split('\n')).toContain(`    - Pinned: ${ESCAPED}`);
    expect(markdown.split('\n')).toContain(`    - Now: ${ESCAPED}`);
  });

  it('shortens a reason and both messages', () => {
    const long = 'r'.repeat(MESSAGE_CAP + 1);
    const cut = `${'r'.repeat(MESSAGE_CAP)}…`;
    const markdown = accepting([bad({ accepted: { reason: long } }), row('odd', {}, { verdict: 'fail' })], {
      acceptList: { unused: [], unmatchedPins: [{ rule: 'odd', scanner: 'afdocs', pinned: [long], current: long }] },
    });
    const lines = markdown.split('\n');

    expect(lines).toContain(`  - Reason: ${cut}`);
    expect(lines).toContain(`    - Pinned: ${cut}`);
    expect(lines).toContain(`    - Now: ${cut}`);
  });

  it('keeps the count, titles, reasons and unused entries in a summary that is too long', () => {
    const texts = Array.from({ length: 1100 }, () => ['x'.repeat(MESSAGE_CAP)]);
    const summary = renderSummary(report({
      rows: [bad(), row('fine', {})], tally, acceptList: { unused: ['fine'], unmatchedPins: [] },
    }), {
      detail: { afdocs: [{ kind: 'table', heading: 'T', columns: ['Text'], rows: texts }] },
      failingPagesCap: 5, catalog: { jobs: JOBS, rules: RULES, sources: SOURCES }, fullReport: FULL_REPORT, path: 'out/scorecard.md',
    });

    expect(summary).toContain('· ☑️ 1 accepted\n');
    expect(summary).toContain('\n\n### Accepted\n\n- ☑️ **bad title** (high)\n  - Reason: On purpose.\n\n'
      + 'Not needed this run:\n- fine title passes now. If it keeps passing, remove it from the accept file.\n\n'
      + 'This scorecard is shortened');
    expect(summary).not.toContain('Blocked: Amazonbot.');
  });
});

describe('the own scanner', () => {
  const catalog = loadCatalog();
  const titleOf = (id: string) => catalog.rules.find((rule) => rule.id === id)!.title;
  const using = { detail: {}, failingPagesCap: 5, catalog, fullReport: FULL_REPORT };
  const scorecard = (extra: Partial<Report> = {}) => renderScorecard({ ...ownReport, ...extra }, using);
  const withOwn = (extra: Partial<NonNullable<Report['own']>>) => scorecard({ own: { ...ownReport.own!, ...extra } });
  const NOTE = "This run mixes Rollcall's own scanner with other scanners. The own scanner is meant to be run in their place, not beside them.";
  const LINE = "- [Rollcall's own checks](https://github.com/andrewconnell/agentic-rollcall): ";

  it('matches its snapshot', async () => {
    await expect(scorecard()).toMatchFileSnapshot('./__snapshots__/scorecard-own.md');
  });

  it('says in the brief how many pages it judged, where, and for which profiles', () => {
    const lines = renderBrief(ownReport, using).split('\n');
    expect(lines).toContain(`${LINE}4 pages; local, no URL is sent to a scanning service`);
    expect(lines).toContain('Profiles: content, ecommerce. 12 rules are outside these profiles and were not run.');
    expect(lines).not.toContain(NOTE);
  });

  it('gives the reason when it was unavailable', () => {
    const scanners: Report['scanners'] = [
      { scanner: 'rollcall', available: false, reason: 'no page matches', scope: null, headline: null },
    ];
    expect(scorecard({ scanners }).split('\n')).toContain(`${LINE}unavailable: no page matches`);
  });

  it('words the profiles by what they leave out', () => {
    expect(withOwn({ profiles: 'all', leftOut: 0 }).split('\n')).toContain('Profiles: all');
    expect(withOwn({ leftOut: 1 })).toContain('. 1 rule is outside these profiles and was not run.\n');
  });

  it('says why no page was judged, with the reason escaped and cut', () => {
    const unjudged = { url: 'https://a.test/[x]', reason: `<b>${'x'.repeat(MESSAGE_CAP)}` };
    expect(withOwn({ unjudged })).toContain('\nNo page was judged. https://a.test/\\[x\\]: &lt;b&gt;xxx');
    expect(withOwn({ unjudged })).not.toContain('x'.repeat(MESSAGE_CAP));
    expect(withOwn({ unjudged: { url: 'https://a.test/', reason: 'reset' }, mixed: true }))
      .toContain("\nNo page was judged by Rollcall's own scanner. https://a.test/: reset\n");
  });

  it('says how many pages are past max-pages, also in the brief and in a shortened summary', () => {
    const cut = { ...ownReport, own: { ...ownReport.own!, pages: 4, dropped: 3 } };
    const line = '3 pages are past max-pages (4) and were not scanned.';
    const detail: Detail = {
      rollcall: [{ kind: 'table', heading: 'T', columns: ['Text'], rows: Array<string[]>(1100).fill(['x'.repeat(MESSAGE_CAP)]) }],
    };
    const summary = renderSummary(cut, { ...using, detail, path: 'out/scorecard.md' });
    expect(summary).toContain('This scorecard is shortened');
    for (const text of [renderBrief(cut, using), renderScorecard(cut, using), summary]) {
      expect(text.split('\n')).toContain(line);
    }
    expect(withOwn({ pages: 4, dropped: 1 })).toContain('\n1 page is past max-pages (4) and was not scanned.\n');
    expect(withOwn({ pages: 4, dropped: 3, mixed: true }))
      .toContain("\n3 pages are past max-pages (4) and were not scanned by Rollcall's own scanner.\n");
    expect(scorecard()).not.toContain('max-pages');
  });

  it('lists the excluded rules with their reasons, and the exclusions not needed', () => {
    expect(titles(scorecard())).toContain('Excluded (1)');
    expect(section(scorecard(), 'Excluded')).toEqual([
      `- **${titleOf('sitemap')}**: The build adds the sitemap when it deploys.`,
      'Not needed this run:',
      "- 'mcp-server-card' is excluded, but the profiles already leave it out",
    ]);
  });

  it('has only the note when no exclusion was needed', () => {
    const markdown = withOwn({ excluded: [] });
    expect(titles(markdown).join()).not.toContain('Excluded');
    expect(markdown).toContain(
      "\n\nNot needed this run:\n- 'mcp-server-card' is excluded, but the profiles already leave it out\n\n<details>",
    );
  });

  it('adds nothing when the file excludes no rule', () => {
    expect(withOwn({ excluded: [], unusedExclusions: [] })).not.toContain('\n\n\n');
  });

  it('keeps a hostile reason of an exclusion on its line, as text', () => {
    const reason = 'a | b `c`\n</details><script>alert(1)</script> [x](javascript:1) & "d"';
    expect(section(withOwn({ excluded: [{ rule: 'sitemap', reason }] }), 'Excluded')[0]).toBe(
      `- **${titleOf('sitemap')}**: a \\| b \`c\` &lt;/details&gt;&lt;script&gt;alert(1)&lt;/script&gt; \\[x\\](javascript:1) &amp; "d"`,
    );
  });

  it('lists the site checks that ended in an error, with why', () => {
    expect(titles(scorecard())).toContain('Could not be checked (1)');
    expect(section(scorecard(), 'Could not be checked')).toEqual([
      `- **${titleOf('robots-txt')}**: no answer within 20 seconds`,
    ]);
    const rows = ownReport.rows.filter(({ ruleId }) => ruleId !== 'robots-txt');
    expect(titles(scorecard({ rows })).join()).not.toContain('Could not be checked');
    expect(titles(render({ rows: [row('one', { afdocs: found('error') })] })).join()).not.toContain('Could not be checked');
  });

  it('titles the pages by what is wrong with them', () => {
    const rows = ownReport.rows.filter(({ ruleId }) => ruleId === 'document-title');
    expect(titles(scorecard({ rows }))).toContain('Pages that could not be checked (1)');
  });

  it('groups the rules it did not check by reason', () => {
    const title = (id: string) => `  - ${titleOf(id)}`;
    expect(titles(scorecard())).toContain('Not checked (5)');
    expect(section(scorecard(), 'Not checked')).toEqual([
      '- needs the public site (1)', title('https'),
      '- needs a browser (1)', title('keyboard-access'),
      '- needs a hosted service (1)', title('ai-citations'),
      '- not checked yet (2)', title('content-dates'), title('agent-checkout'),
    ]);
  });

  it('leaves both sections out when there is nothing in them', () => {
    const all = titles(withOwn({ excluded: [], notChecked: [], unusedExclusions: [] })).join();
    expect(all).not.toMatch(/Excluded|Not checked/);
  });

  it('names the matching checks of the other scanners under a failure and a warning', () => {
    expect(section(scorecard(), 'Failing rules')).toContain('  - See also: IsAgentReady (ia.image-alt)');
    expect(section(scorecard(), 'Warnings').join()).toContain('  - See also: afdocs (');
  });

  it('has no "See also" for a rule that maps no other scanner', () => {
    const rules = catalog.rules.map((rule) => ({ ...rule, checks: {} }));
    expect(renderScorecard(ownReport, { ...using, catalog: { ...catalog, rules } })).not.toContain('See also');
  });

  it('writes the title of a source as text', () => {
    const sources = SOURCES.map((source) => ({ ...source, title: '<b>[x](y)' }));
    const rows = [row('one', { afdocs: found('fail') }, { verdict: 'fail', accepted: { reason: 'x' } })];
    const markdown = renderScorecard(report({ rows }), {
      detail: {}, failingPagesCap: 5, catalog: { jobs: JOBS, rules: [], sources }, fullReport: FULL_REPORT,
    });
    expect(markdown).toContain('  - &lt;b&gt;\\[x\\](y) 🔴');
    expect(markdown).not.toContain('<b>[x]');
  });

  it('names the matching ids of an add-on after those of the scanners', () => {
    const checks = { ahrefs: ['some issue'], afdocs: ['a-check'] };
    const rules = catalog.rules.map((rule) => ({ ...rule, checks }));
    expect(renderScorecard(ownReport, { ...using, catalog: { ...catalog, rules } }))
      .toContain('See also: afdocs (a-check), Ahrefs (some issue)');
  });

  it('says under the goal how its check judges the rule, and only where it judged', () => {
    const rules = catalog.rules.map((rule) => ({ ...rule, judging: `More than <10> [${rule.id}] fail.` }));
    const told = (report: Report) => renderScorecard(report, { ...using, catalog: { ...catalog, rules } })
      .split('\n').flatMap((line, index, lines) => (line.startsWith('  - How Rollcall judges it: ')
        ? [[lines[index - 1]!.slice(0, 10), line]] : []));
    const lines = ['image-alt-text', 'llms-txt-structure'].map((id) => [
      '  - Goal: ', `  - How Rollcall judges it: More than &lt;10&gt; \\[${id}\\] fail.`]);
    expect(told(ownReport)).toEqual(lines);
    expect(told(mixedReport)).toEqual(lines);
    const cells = { afdocs: ownReport.rows.find(({ ruleId }) => ruleId === 'image-alt-text')!.cells.rollcall! };
    const { own: _own, ...others } = ownReport;
    const aggregate = { ...others, rows: [{ ...ownReport.rows.find(({ verdict }) => verdict === 'fail')!, cells }] };
    expect(told(aggregate)).toEqual([]);
    expect(scorecard()).not.toContain('How Rollcall judges it');   // neither rule states it
  });

  it('has one column, and says beside a dot which pages could not be checked', () => {
    const lines = section(scorecard(), 'All rules');
    expect(lines[1]).toBe('| Category | Rule | Result |');
    expect(lines.filter((line) => line.endsWith('| 🟢 · 1 page could not be checked |'))).toHaveLength(1);
    expect(lines.filter((line) => line.endsWith('| 🔴 (2/4 pages) · 1 page could not be checked |'))).toHaveLength(1);
    expect(lines.filter((line) => line.endsWith('| 🟡 |'))).toHaveLength(1);
  });

  it('explains its own dots only', () => {
    const [legend] = section(scorecard(), 'All rules');
    expect(legend).toContain("Rollcall's own verdict");
    expect(legend).toContain('(n/m pages) means that n of the m pages scanned fail');
    expect(legend).not.toMatch(/afdocs|†|empty cell/);
  });

  it('has no section about other scanners', () => {
    expect(titles(scorecard()).join()).not.toMatch(/disagree|detail|Unmapped/);
  });

  it('lists the pages it could not check after the failing ones', () => {
    const items = [
      `- 🔴 [${OWN_SITE}about](${OWN_SITE}about) (rollcall)`,
      `- 🔴 [${OWN_SITE}blog](${OWN_SITE}blog) (rollcall)`,
      `- ⚫ [${OWN_SITE}gone](${OWN_SITE}gone) (rollcall, could not be checked: the page answered 404)`,
    ];
    expect(titles(scorecard())).toContain('Pages to fix, or that could not be checked (3)');
    expect(section(scorecard(), 'Pages to fix, or that could not be checked')).toEqual(expect.arrayContaining(items));
    // the rule that passes lists its unread page too
    expect(renderFailingPages(ownReport).split('\n').filter((line) => line.startsWith('- ')))
      .toEqual([items[2], ...items]);
  });

  it("keeps another scanner's verdict on a page that it could not check itself", () => {
    const cells = {
      afdocs: found('fail', { pages: [page('a'), page('b', 'error')] }),
      rollcall: found('pass', { pages: [page('a', 'error'), page('c', 'error')] }),
    };
    const lines = renderFailingPages({ ...mixedReport, rows: [failing('one', { cells })] }).split('\n');
    expect(lines.filter((line) => line.startsWith('- '))).toEqual([
      '- 🔴 [https://example.com/a](https://example.com/a) (afdocs)',
      '- ⚫ [https://example.com/c](https://example.com/c) (rollcall, could not be checked)',
    ]);
  });

  it('names the entries of the accept file whose rules it did not run', () => {
    const accepted = applyAcceptList(ownReport, [{ rule: 'https', reason: 'x', pin: null }], new Map());
    expect(section(renderScorecard(accepted, using), 'Accepted')).toEqual([
      'Not needed this run:',
      `- ${titleOf('https')} was not judged this run, so its entry was not used.`,
    ]);
  });

  it('stays readable in a job summary', () => {
    const options = { ...using, path: 'out/scorecard.md' };
    expect(renderSummary(ownReport, options)).toBe(scorecard());
    expect(renderSummary(mixedReport, options)).toContain(NOTE);
  });

  describe('beside another scanner', () => {
    const mixed = renderScorecard(mixedReport, using);

    it('says at the top that this is not its intended use', () => {
      expect(mixed.split('\n').slice(0, 4)).toEqual([expect.stringMatching(/^## /), '', NOTE, '']);
    });

    it('is one more column', () => {
      const lines = section(mixed, 'All rules');
      expect(lines[1]).toBe('| Category | Rule | isitagentready | isagentready | afdocs | rollcall |');
      expect(lines.filter((line) => line.endsWith('|  |  | 🟢 | 🟡 |'))).toHaveLength(1);
      expect(lines.filter((line) => line.endsWith('|  |  | 🟢 |  |'))).toHaveLength(1);
      expect(lines[0]).toContain('afdocs passes some checks on a threshold');
      expect(lines[0]).toContain('An empty cell of Rollcall can also mean');
    });

    it('says that the profiles were its own, and gives no "See also"', () => {
      expect(mixed).toContain("12 rules are outside these profiles and were not run by Rollcall's own scanner.");
      expect(mixed).not.toContain('See also');
      expect(titles(mixed)).toEqual(expect.arrayContaining(['Excluded (1)', 'Not checked (5)']));
    });
  });
});

describe('add-ons', () => {
  const catalog = loadCatalog();
  const using = { detail: {}, failingPagesCap: 5, catalog, fullReport: FULL_REPORT };
  const markdown = (given: Report) => renderScorecard(given, using);
  const [block] = addonReport.addons!;
  const withBlock = (over: Partial<typeof block>, given: Report = addonReport): Report =>
    ({ ...given, addons: [{ ...block!, ...over }] });
  const LINE = '- [Ahrefs](https://ahrefs.com/site-audit): ';
  const NOTE = "  - Ahrefs (`as of Ahrefs' last crawl`): ";
  const accept = (given: Report) => applyAcceptList(given, [{ rule: 'image-alt-text', reason: 'x', pin: null }], new Map());
  const without = ({ addons: _addons, ...given }: Report): Report => given;

  // all that findings add to a scorecard, taken out again
  const stripped = (text: string) => text
    .replace(/<details><summary><b>(Findings|Unmapped findings) of Ahrefs[^]*?<\/details>\n\n?/g, '')
    .split('\n').filter((line) => !line.startsWith(LINE) && !line.startsWith(NOTE) && !line.startsWith('  - Ahrefs: ')).join('\n')
    .trimEnd();

  it('matches its snapshot', async () => {
    await expect(markdown(addonReport)).toMatchFileSnapshot('./__snapshots__/scorecard-addons.md');
  });

  it('says a finding under its rule, below what the scanner said', () => {
    const lines = (title: string, given = addonReport) => section(markdown(given), title);
    const after = (found: string[], line: string) => found[found.findIndex((text) => text.startsWith('  - rollcall') || text.includes('Rollcall 🔴')) + 1] === line;
    expect(after(lines('Failing rules'), `${NOTE}\`Images without a text\` (\`Error\`, \`crawled\`: 12)`)).toBe(true);
    expect(after(lines('Warnings'), `${NOTE}\`Index file is incomplete\` (\`Warning\`, \`crawled\`: 1)`)).toBe(true);
    expect(after(lines('Accepted', accept(addonReport)), `${NOTE}\`Images without a text\` (\`Error\`, \`crawled\`: 12)`)).toBe(true);
    expect(lines('Failing rules', { ...mixedReport, addons: addonReport.addons! })).toContain(`${NOTE}\`Images without a text\` (\`Error\`, \`crawled\`: 12)`);
  });

  it('lists the findings around the table of all rules, in the order of the sections', () => {
    const names = titles(markdown({ ...addonReport, unmapped: [row('afdocs:x', { afdocs: found('pass') })] }));
    expect(names).toEqual([
      'Failing rules (1)', 'Warnings (1)', 'Excluded (1)', 'Not checked (5)', 'Could not be checked (1)', 'Findings of Ahrefs (6)',
      'All rules (4)', 'Unmapped checks (1)', 'Unmapped findings of Ahrefs (1)', 'Pages to fix, or that could not be checked (3)',
    ]);
  });

  it('shows them in the brief, and in a summary that is too long', () => {
    const line = `${LINE}7 findings, \`as of Ahrefs' last crawl\`; in no count`;
    const detail: Detail = {
      rollcall: [{ kind: 'table', heading: 'T', columns: ['Text'], rows: Array<string[]>(1100).fill(['x'.repeat(MESSAGE_CAP)]) }],
    };
    const summary = renderSummary(addonReport, { ...using, detail, path: 'out/scorecard.md' });
    expect(summary).toContain('This scorecard is shortened');
    for (const text of [renderBrief(addonReport, using), summary]) expect(text.split('\n')).toContain(line);
  });

  it('shows the note beside the name, and the reason of one that is unavailable', () => {
    expect(markdown(withBlock({ findings: [], note: 'may be <cut> @short' })).split('\n'))
      .toContain(`${LINE}no findings, \`as of Ahrefs' last crawl\`. Note: \`may be <cut> @short\``);
    const down = markdown(withBlock({ available: false, reason: 'see [x](https://evil.test)', asOf: null, findings: [] }));
    expect(down.split('\n')).toContain(`${LINE}unavailable: \`see [x](https://evil.test)\``);
    expect(titles(down).join()).not.toContain('Ahrefs');
  });

  it.each<[string, (given: Report) => Report]>([
    ['a run', (given) => given],
    ['a run with an accepted rule', accept],
    ['a mixed run', (given) => ({ ...mixedReport, ...(given.addons && { addons: given.addons }) })],
  ])('changes nothing else of the scorecard of %s', (_name, of) => {
    const plain = markdown(of(ownReport));
    const many = Array.from({ length: 300 }, () => block!.findings[0]!);
    expect(plain).not.toContain('Ahrefs (`as of');
    for (const given of [addonReport, withBlock({ findings: many }), withBlock({ available: false, reason: 'x', asOf: null, findings: [] })]) {
      expect(markdown(of(given))).not.toBe(plain);
      expect(stripped(markdown(of(given)))).toBe(plain.trimEnd());
      expect(renderFailingPages(of(given))).toBe(renderFailingPages(of(ownReport)));
    }
    expect(markdown(without(of(addonReport)))).toBe(plain);
  });

  // each in every place where a scorecard shows a text of an add-on
  const HEX = '1234567890abcdef1234567890abcdef12345678';
  it.each([
    ':tada:', ':octocat:', 'a:+1:b', '::tada::', ':shipit:', HEX, 'deadbee', `a ${HEX} b`, 'ABC-123',
    '@octocat', '@org/team', 'a @octocat, b', '(@octocat)', '@\u200Boctocat', '#123', 'owner/repo#1', 'o/r@deadbee', 'GH-1', 'gh-12',
    'https://evil.test/x', 'HTTP://EVIL.TEST', 'http:\u200B//evil.test', 'ftp://evil.test', 'www.evil.test', 'WWW.evil.test',
    'evil.test/path', 'mailto:a@evil.test', 'xmpp:a@evil.test', 'a@evil.test', 'javascript:alert(1)', 'data:text/html,x',
    '[x](javascript:1)', '[x](https://evil.test)', '![x](http://evil.test/p.png)', '[x][y]', '[x]: http://evil.test', '[^1]', '[^1]: x', '[ ] a',
    '<https://evil.test>', '<img src=x onerror=1>', '<!-- -->', '<!--', '<script>alert(1)</script>', '</details>', '</code>',
    '</summary></b>', '<svg/onload=1>', '<?x', '<![CDATA[', '&#64;octocat', '&commat;octocat', '&lt;b&gt;', '&amp;', '&#96;',
    '`a`', '``b``', '```', '```js', '` a', 'a `', '\\`', '~~~', '*a*', '**b**', '_c_', '__d__', '~~e~~', '~f~', '***',
    'a | b', '|', '||', '\\|', '\\\\|', 'a \\', '\\\\', '| --- |', '---', '===', '# a', 'a\n# b', 'a\n\n- b', 'a\n> b', 'a\n\n    b', '1. a', '+ a',
    '::set-output name=a::b', '\n::error::x', '##[error]x', '$x$', '$$x$$', '\u202Ea\u2066b', 'a\tb', '\u0000a', "'", '"', '=cmd', '\u2028a',
    'x'.repeat(1_000_000), '`'.repeat(3000), '|'.repeat(3000),
  ])('shows %j as one piece of code, and nothing else', (text) => {
    const [first] = block!.findings;
    const page = (value: string) => micromark(
      markdown(withBlock({ asOf: value, note: value, findings: ['image-alt-text', 'sitemap', null].map((rule) => ({
        ...first!, message: value, level: value, countField: value, rule,
      })) })) + markdown(withBlock({ available: false, reason: value, asOf: null, findings: [] })),
      { allowDangerousHtml: true, extensions: [gfmTable()], htmlExtensions: [gfmTableHtml()] },
    );
    const codes = (html: string) => [...html.matchAll(/<code>([^<]*)<\/code>/g)].map((match) => match[1]!);
    const html = page(text);

    // the page is that of a harmless text, but for what stands inside the code
    const outside = (all: string) => all.replace(/<code>[^<]*<\/code>/g, '<code></code>');
    expect(outside(html)).toBe(outside(page('text')));
    const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
    const written = (value: string) => value.replace(/[&<>"]/g, (found) => entities[found]!);
    const line = plain(text).replaceAll('`', 'ʼ').replaceAll('##[', '## [');
    const short = shorten(line, 40);
    // a cell parts a backslash from the pipe after it
    const expected = [line, short].flatMap((value) => [value, value.replace(/(?<=\\)\|/g, ' |')]).map(written);
    expect(codes(html)).toHaveLength(codes(page('text')).length);
    expect(codes(html).filter((code) => !expected.includes(code))).toEqual([]);
  });

  it('names the source once under a rule that has a finding of it', () => {
    const rules = catalog.rules.map((rule) => ({ ...rule, checks: { ...rule.checks, ahrefs: ['some issue'] } }));
    const lines = (given: Report) => section(renderScorecard(given, { ...using, catalog: { ...catalog, rules } }), 'Failing rules')
      .filter((line) => line.startsWith('  - See also'));
    expect(lines(ownReport)).toEqual(['  - See also: IsAgentReady (ia.image-alt), Ahrefs (some issue)']);
    expect(lines(addonReport)).toEqual(['  - See also: IsAgentReady (ia.image-alt)']);
    expect(lines(withBlock({ findings: block!.findings.slice(1) }))).toEqual(lines(ownReport));
  });

  it('writes the reason of a skipped check as code, in its cell', () => {
    const rows = addonReport.rows.map((row) => (row.ruleId === 'document-title'
      ? { ...row, verdict: 'skip' as const, cells: { rollcall: found('skip', { message: 'a | <b> @someone https://a.test/' }) } } : row));
    expect(markdown({ ...addonReport, rows })).toContain('| 3 | not judged: skipped: `a \\| <b> @someone https://a.test/` |');
  });

  it('leaves the findings out of a job summary that is too long with them, and nothing else', () => {
    const options = { ...using, path: 'out/scorecard.md' };
    const wide = '界'.repeat(MESSAGE_CAP);
    const given = withBlock({ findings: Array.from({ length: 100 }, () => ({ ...block!.findings.at(-1)!, message: wide })) });
    const table = (length: number): Detail => ({
      rollcall: [{ kind: 'table', heading: 'T', columns: ['Text'], rows: Array.from({ length }, () => ['x'.repeat(MESSAGE_CAP)]) }],
    });

    expect(renderSummary(given, { ...options, detail: {} })).toBe(markdown(given));
    const detail = table(800);
    const summary = renderSummary(given, { ...options, detail });
    expect(Buffer.byteLength(summary)).toBeLessThanOrEqual(SUMMARY_CAP_BYTES);
    expect(summary).toContain('findings, `as of');
    expect(summary).not.toContain('Findings of Ahrefs');
    const NOTE_OUT = 'The findings of the add-ons are left out, because this scorecard is too long for a job summary with them. '
      + 'The full scorecard is in the output file out/scorecard.md.\n';
    expect(summary.endsWith(`\n\n${NOTE_OUT}`)).toBe(true);
    expect(stripped(summary.replace(NOTE_OUT, ''))).toBe(stripped(renderScorecard(without(given), { ...using, detail })));

    // too long also without them
    expect(renderSummary(given, { ...options, detail: table(1100) })).toContain('This scorecard is shortened');
  });

  it('shows the first findings of very many, and how many there are', () => {
    const many = (rule: string | null) => Array.from({ length: 100_000 }, () => ({ ...block!.findings[0]!, rule }));
    const text = markdown(withBlock({ findings: [...many('image-alt-text'), ...many(null)] }));
    expect(titles(text)).toEqual(expect.arrayContaining(['Findings of Ahrefs (100000)', 'Unmapped findings of Ahrefs (100000)']));
    expect(text.split('The first 100 are shown, and 99900 more are in report.json.')).toHaveLength(3);
    expect(text).toContain('  - Ahrefs: 99990 more findings for this rule are in report.json');
    expect(text.length).toBeLessThan(50_000);
  });
});
