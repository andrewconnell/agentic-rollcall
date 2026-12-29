import { describe, expect, it } from 'vitest';
import { MESSAGE_CAP } from '../../src/render/markdown.ts';
import { renderFailingPages, renderScorecard, renderSummary, SUMMARY_CAP_BYTES } from '../../src/render/scorecard.ts';
import type { CatalogRule, Cell, Detail, PageStatus, Report, Row, ScannerId, Status } from '../../src/types.ts';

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
    tally: { pass: 1, warn: 2, fail: 3, skip: 4, applicable: 6 },
    rows: [],
    unmapped: [],
    raw: {},
    ...extra,
  };
}

function render(
  extra: Partial<Report> = {},
  cap = 5,
  detail: Detail = {},
  rules: Array<Pick<CatalogRule, 'id' | 'description'>> = [],
) {
  return renderScorecard(report(extra), { detail, failingPagesCap: cap, rules });
}

// The lines of one `###` section, without its heading.
function section(markdown: string, title: string): string[] {
  const body = markdown.split(`### ${title}\n`)[1]?.split('\n### ')[0] ?? '';
  return body.split('\n').filter((line) => line !== '');
}

describe('renderScorecard', () => {
  it('heads the page with the target, each scanner and the tally', () => {
    const lines = render().split('\n');

    expect(lines[0]).toBe('## Rollcall for Agent Readiness: https://example.com/');
    expect(lines).toContain(
      '- [IsItAgentReady](https://isitagentready.com/): Level 3 — Three (1 URL)',
    );
    expect(lines).toContain('- [IsAgentReady](https://isagentready.com/): B · 82 (site)');
    expect(lines).toContain('- [afdocs](https://afdocs.dev/): no score (pages)');
    expect(lines).toContain('1 🟢 pass · 2 🟡 warn · 3 🔴 fail · 4 ⚪ skip');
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
    }, 5, {}, [{ id: 'high', description: 'Agents can <read>\n[it](https://evil.test).' }]);

    expect(section(markdown, 'Fix first')).toEqual([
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

    expect(section(markdown, 'Fix first').at(-1))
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
    }, 5, {}, [{ id: 'high', description: 'The goal.' }]);

    expect(markdown.indexOf('### Warnings')).toBeGreaterThan(markdown.indexOf('### Fix first'));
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

    expect(section(markdown, 'Fix first')).toEqual([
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

    for (const title of ['Fix first', 'Warnings', 'Scanners disagree', 'Unmapped checks', 'Pages to fix']) {
      expect(markdown).not.toContain(`### ${title}`);
    }
    expect(markdown).not.toContain('detail');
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

  it('adds each non-empty detail under its scanner, one heading level down', () => {
    const markdown = render({}, 5, {
      afdocs: [{ kind: 'table', heading: 'Score by section', columns: ['A'], rows: [['b']] }],
      isagentready: [],
      isitagentready: [{ kind: 'note', text: 'first' }],
    });

    expect(markdown.endsWith([
      '### isitagentready detail', '', 'first', '',
      '### afdocs detail', '', '#### Score by section', '',
      '| A |', '| --- |', '| b |', '',
    ].join('\n'))).toBe(true);
    expect(markdown).not.toContain('isagentready detail');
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
    expect(markdown).not.toContain('### Fix first');
    expect(markdown).not.toContain('### Warnings');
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
  const LONG = 'x'.repeat(SUMMARY_CAP_BYTES + 1);

  it('is the scorecard itself while that fits', () => {
    const scorecard = 'x'.repeat(SUMMARY_CAP_BYTES);
    expect(renderSummary(report(), { scorecard, path: PATH, rules: [] })).toBe(scorecard);
  });

  it('counts bytes, not characters', () => {
    const scorecard = '🔴'.repeat(SUMMARY_CAP_BYTES / 4 + 1);
    expect(renderSummary(report(), { scorecard, path: PATH, rules: [] })).not.toBe(scorecard);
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
    }), { scorecard: LONG, path: PATH, rules: [] });

    expect(summary).toContain('no score; the first URL did not answer (1 of 2 URLs)');
    expect(summary).not.toContain('URLs that did not answer');
  });

  it('keeps the headline, the tally, the failures and the warnings, and names the file', () => {
    const summary = renderSummary(report({
      rows: [
        row('bad', { afdocs: found('fail', { pages: [page('a')] }) }, { verdict: 'fail' }),
        row('odd', { afdocs: found('warn') }, { verdict: 'warn' }),
      ],
    }), { scorecard: LONG, path: 'out/[x](y).md', rules: [] });

    for (const kept of [
      '## Rollcall for Agent Readiness: https://example.com/\n', 'Level 3 — Three', '3 🔴 fail',
      '### Fix first', '**Failing: bad title**', '### Warnings', '**Warning: odd title**',
    ]) expect(summary).toContain(kept);
    expect(summary).not.toContain('### All rules');
    expect(summary).not.toContain('### Pages to fix');
    expect(summary.endsWith('\n\nThis scorecard is shortened, because the full one is too long for a job summary. '
      + 'The full scorecard is in the output file out/\\[x\\](y).md.\n')).toBe(true);
  });

  it('stays under the limit when the failures alone pass it', () => {
    const message = '🔴'.repeat(MESSAGE_CAP);
    const rows = Array.from({ length: 1000 }, (_, index) =>
      row(`r${index}`, { afdocs: found('fail', { message }) }, { verdict: 'fail' }));
    const summary = renderSummary(report({ rows }), { scorecard: LONG, path: PATH, rules: [] });

    expect(Buffer.byteLength(summary)).toBeLessThanOrEqual(SUMMARY_CAP_BYTES);
    expect(Buffer.byteLength(summary)).toBeGreaterThan(SUMMARY_CAP_BYTES * 0.99);
    expect(summary).toContain('**Failing: r0 title**');
    expect(summary).toContain(`The full scorecard is in the output file ${PATH}.`);
  });
});

describe('accepted rules', () => {
  const RULES = [{ id: 'bad', description: 'The site does the thing.' }];
  const REASON = { reason: 'On purpose.' };
  const bad = (extra: Partial<Row> = {}) => row('bad', {
    isagentready: found('fail', { message: 'Blocked: Amazonbot.', link: 'https://isagentready.com/bad' }),
    afdocs: found('pass'),
  }, { verdict: 'fail', severity: 'high', references: ['https://example.com/spec'], accepted: REASON, ...extra });
  const tally = { pass: 1, warn: 0, fail: 0, skip: 0, applicable: 1, accepted: 1 };
  const acceptList = { unused: [], unmatchedPins: [] };
  const accepting = (rows: Row[], extra: Partial<Report> = {}) =>
    render({ rows, tally, acceptList, ...extra }, 5, {}, RULES);
  const titleLines = (markdown: string) => markdown.split('\n').filter((line) => line.startsWith('| content |'));

  it('moves an accepted failure from "Fix first" to "Accepted", with its reason and message', () => {
    const markdown = accepting([bad()]);

    expect(markdown).not.toContain('### Fix first');
    expect(section(markdown, 'Accepted')).toEqual([
      '- ☑️ **bad title** (high)',
      '  - Reason: On purpose.',
      '  - IsAgentReady 🔴: Blocked: Amazonbot.',
      '  - Links: [IsAgentReady](https://isagentready.com/bad), [reference](https://example.com/spec)',
    ]);
    expect(markdown).toContain('1 🟢 pass · 0 🟡 warn · 0 🔴 fail · 0 ⚪ skip · 1 ☑️ accepted\n');
    expect(titleLines(markdown)).toEqual(['| content | bad title ☑️ |  | 🔴 | 🟢 |']);
    expect(section(markdown, 'All rules')[0]).toMatch(/☑️ accepted by the site owner \(not counted\)\.$/);
  });

  it('moves an accepted warning out of "Warnings", with its page counts', () => {
    const pages = [page('a', 'warn'), page('b', 'pass')];
    const markdown = accepting([row('odd', {
      isitagentready: found('warn', { message: '' }),
      afdocs: found('warn', { pages }),
    }, { verdict: 'warn', accepted: REASON })]);

    expect(markdown).not.toContain('### Warnings');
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
    const headings = markdown.split('\n').filter((line) => line.startsWith('### '));

    expect(headings.slice(0, 4)).toEqual(['### Fix first', '### Warnings', '### Accepted', '### Scanners disagree']);
    expect(section(markdown, 'Accepted').filter((line) => line.startsWith('- '))).toEqual([
      '- ☑️ **bad title** (high)', '- ☑️ **minor title** (low)',
    ]);
    expect(section(markdown, 'Scanners disagree')).toContain('| bad title | isagentready | 🔴 | Blocked: Amazonbot. |');
  });

  it('says nothing of acceptance when nothing is accepted or unused', () => {
    const markdown = accepting([bad({ accepted: undefined })], { tally: { ...tally, accepted: 0 } });

    expect(markdown).not.toContain('### Accepted');
    expect(markdown).not.toContain('☑️');
  });

  it('lists the entries not needed, by whether the rule passes or was not judged', () => {
    const rows = [row('fine', {}), row('idle', {}, { verdict: 'skip' })];
    const markdown = accepting(rows, {
      tally: { ...tally, accepted: 0 }, acceptList: { unused: ['idle', 'fine'], unmatchedPins: [] },
    });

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

  it.each<['fail' | 'warn', string]>([['fail', 'Fix first'], ['warn', 'Warnings']])(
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

      expect(section(markdown, title).slice(2)).toEqual([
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

    expect(section(markdown, 'Fix first').slice(2)).toEqual([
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

    expect(section(markdown, 'Fix first').slice(3, 5)).toEqual([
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
    expect(markdown).not.toContain('<b>');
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

  it.each([
    ['the detail', {}],
    ['the failures', { message: '🔴'.repeat(MESSAGE_CAP) }],
  ])('keeps the count, titles, reasons and unused entries in a summary too long because of %s', (_name, extra) => {
    const rows = Array.from({ length: 'message' in extra ? 1000 : 1 }, (_, index) =>
      row(`r${index}`, { afdocs: found('fail', extra) }, { verdict: 'fail' }));
    const summary = renderSummary(report({
      rows: [...rows, bad(), row('fine', {})], tally, acceptList: { unused: ['fine'], unmatchedPins: [] },
    }), {
      scorecard: 'x'.repeat(SUMMARY_CAP_BYTES + 1), path: 'out/scorecard.md', rules: RULES,
    });

    expect(summary).toContain('· 1 ☑️ accepted\n');
    expect(summary).toContain('\n\n### Accepted\n\n- ☑️ **bad title** (high)\n  - Reason: On purpose.\n\n'
      + 'Not needed this run:\n- fine title passes now. If it keeps passing, remove it from the accept file.\n\n'
      + 'This scorecard is shortened');
    expect(summary).not.toContain('Blocked: Amazonbot.');
    expect(Buffer.byteLength(summary)).toBeLessThanOrEqual(SUMMARY_CAP_BYTES);
  });
});
