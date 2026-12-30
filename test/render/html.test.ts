import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../../src/catalog.ts';
import { escapeHtml, renderHtml } from '../../src/render/html.ts';
import { MESSAGE_CAP } from '../../src/render/markdown.ts';
import type {
  CatalogRule, Cell, Detail, PageStatus, Report, Row, ScannerId, Status, Tally,
} from '../../src/types.ts';
import { JOBS } from '../stubs.ts';
import { recorded } from './report-fixture.ts';

const HOSTILE = `</style><script>alert(1)</script>"'><img src=x onerror=alert(1)>`;
const OPTIONS = { detail: {}, catalog: loadCatalog(), font: '' };
const ZERO: Tally = { pass: 0, warn: 0, fail: 0, skip: 0, applicable: 0 };
const HOME = 'https://example.com/';

function found(status: Status, extra: Partial<Cell> = {}): Cell {
  const pages = extra.pages ?? [];
  return {
    status, message: `${status} message`, link: null, checkIds: ['check'], pages,
    testedPages: pages.length,
    failingPages: pages.filter((page) => page.status === 'fail').length,
    mixed: false, ...extra,
  };
}

function row(ruleId: string, verdict: Row['verdict'], cells: Row['cells'], extra: Partial<Row> = {}): Row {
  return {
    ruleId, title: `${ruleId} title`, category: 'content', job: 'job', severity: 'medium',
    scope: 'page', verdict, flag: null, references: [], cells, ...extra,
  };
}

function report(rows: Row[], extra: Partial<Report> = {}): Report {
  const open = rows.filter((item) => item.accepted === undefined);
  const count = (verdict: Row['verdict']) => open.filter((item) => item.verdict === verdict).length;
  const [pass, warn, fail, skip] = [count('pass'), count('warn'), count('fail'), count('skip')];
  return {
    schemaVersion: 1,
    tool: { name: 'agentic-rollcall', version: '1.2.3' },
    generatedAt: '2026-12-29T01:02:03.000Z',
    target: { primary: HOME, urls: [HOME] },
    scanners: [
      {
        scanner: 'isitagentready', available: true, reason: null, scope: 'url-list',
        headline: { kind: 'level', level: 3, name: 'Three' },
      },
      {
        scanner: 'isagentready', available: true, reason: null, scope: 'site',
        headline: { kind: 'score', score: 82, grade: 'B' },
      },
      { scanner: 'afdocs', available: true, reason: null, scope: 'page-list', headline: null },
    ],
    tally: {
      pass, warn, fail, skip, applicable: pass + warn + fail, accepted: rows.length - open.length,
    },
    rows,
    unmapped: [],
    raw: {},
    ...extra,
  };
}

function render(given: Report, options: { detail?: Detail; rules?: CatalogRule[]; font?: string } = {}): string {
  const { detail = {}, rules = [], font = '' } = options;
  return renderHtml(given, { detail, catalog: { jobs: JOBS, rules }, font });
}

// the markup of one section, '' when the page has none
function section(html: string, id: string): string {
  return html.split(`<section id="${id}"`)[1]?.split('</section>')[0] ?? '';
}

function ids(html: string): string[] {
  return [...html.matchAll(/<section id="([a-z-]+)"/g)].map((match) => match[1]!);
}

// what a reader sees, on one line
function words(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

const at = (name: string, status: Status = 'fail'): PageStatus => ({ url: `${HOME}${name}`, status });
const failing = (id: string, extra: Partial<Row> = {}, cell: Partial<Cell> = {}) =>
  row(id, 'fail', { afdocs: found('fail', cell) }, extra);

describe('escapeHtml', () => {
  it('leaves nothing that ends a text or a quoted attribute', () => {
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});

describe('renderHtml: a safe document', () => {
  it('is one closed document that loads nothing and runs nothing', () => {
    const html = renderHtml(recorded<Report>('report.json'), OPTIONS);
    expect(html).toMatch(/^<!doctype html>\n<html lang="en">/);
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">`);
    expect(html).not.toMatch(/<(script|link|img|iframe)\b/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
    expect(html).not.toContain('@import');
    expect(html).not.toContain('url(');
    expect(html.endsWith('</html>\n')).toBe(true);
  });

  it('keeps hostile text as text wherever it can appear', () => {
    const page = { url: HOSTILE, status: 'fail' as const };
    const cell = { message: HOSTILE, link: HOSTILE, pages: [page, { url: `${HOME}${HOSTILE}`, status: 'warn' as const }] };
    const extra = { title: HOSTILE, category: HOSTILE, references: [HOSTILE] };
    const reason = HOSTILE;
    const pin = { rule: 'one', scanner: 'afdocs' as const, pinned: [HOSTILE], current: HOSTILE };
    const given = report([
      failing('one', { ...extra, flag: 'disagreement' }, cell),
      row('two', 'warn', { afdocs: found('warn', cell) }, extra),
      failing('three', { ...extra, accepted: { reason, messages: { afdocs: [HOSTILE, 'b'] } } }, cell),
      row('four', 'pass', {}, extra),
    ], {
      tool: { name: HOSTILE, version: HOSTILE },
      generatedAt: HOSTILE,
      target: { primary: HOSTILE, urls: [HOSTILE] },
      scanners: [
        {
          scanner: 'isitagentready', available: true, reason: null, scope: 'url-list',
          headline: { kind: 'level', level: 1, name: HOSTILE }, unanswered: [{ url: `${HOME}${HOSTILE}`, reason }],
        },
        {
          scanner: 'isagentready', available: true, reason: null, scope: 'site',
          headline: { kind: 'score', score: 1, grade: HOSTILE },
        },
        { scanner: 'afdocs', available: false, reason, scope: null, headline: null },
      ],
      unmapped: [row('afdocs:x', 'fail', { afdocs: found('fail', cell) }, extra)],
      acceptList: { unused: ['four'], unmatchedPins: [pin] },
    });
    const detail: Detail = {
      afdocs: [
        { kind: 'note', text: HOSTILE },
        {
          kind: 'table', heading: HOSTILE, columns: [HOSTILE],
          rows: [[HOSTILE], [[{ label: HOSTILE, url: `${HOME}${HOSTILE}` }, { label: 'gone', url: HOSTILE }]]],
        },
        { kind: 'findings', heading: HOSTILE, items: [{ severity: HOSTILE, message: HOSTILE, resolution: HOSTILE }] },
      ],
    };
    const job = { id: 'job', title: HOSTILE };
    const rules = [{ ...loadCatalog().rules[0]!, id: 'one', description: HOSTILE }];
    const html = renderHtml(given, { detail, catalog: { jobs: [job], rules }, font: '' });

    expect(html).not.toMatch(/<(script|img)\b/i);
    expect(html.match(/<\/style>/g)).toHaveLength(1);
    // nor did a quote in it end an attribute
    expect(html.replace(/="[^"]*"/g, '')).not.toMatch(/<[^>]*onerror/i);
    expect(ids(html)).toEqual([
      'summary', 'fix-first', 'pages', 'warnings', 'accepted', 'disagreements', 'rules', 'unmapped', 'detail',
    ]);
  });

  it('links web addresses only', () => {
    const html = render(report([
      failing('one', { references: ['javascript:alert(2)', 'https://a.test/?a=1&b=2'] }, {
        link: 'javascript:alert(1)', pages: [{ url: 'javascript:alert(3)', status: 'fail' }],
      }),
    ], { target: { primary: 'javascript:alert(4)', urls: ['javascript:alert(4)'] } }));
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('href="https://a.test/?a=1&amp;b=2"');
  });

  it('cuts every long message', () => {
    const long = 'x'.repeat(MESSAGE_CAP + 1);
    const html = render(report([failing('one', {}, { message: long })]), {
      detail: { afdocs: [{ kind: 'note', text: long }] },
    });
    expect(html).not.toContain(long);
    expect(html.split(`${'x'.repeat(MESSAGE_CAP)}…`)).toHaveLength(3);
  });

  it('embeds the font it is given, and names none without one', () => {
    expect(render(report([]), { font: 'd09GMg==' }))
      .toContain('src:url(data:font/woff2;base64,d09GMg==) format("woff2")');
    expect(render(report([]))).not.toContain('@font-face');
  });
});

describe('renderHtml: the summary', () => {
  it('titles the page by what fails, and links the target', () => {
    const html = render(report([failing('one'), failing('two')]));
    expect(html).toContain('<h1>2 rules fail, in 1 job</h1>');
    expect(html).toContain('<title>Rollcall for Agent Readiness: https://example.com/</title>');
    expect(section(html, 'summary')).toContain('<a href="https://example.com/">https://example.com/</a>');
  });

  it.each([
    ['No rule fails', [row('one', 'pass', {})]],
    ['No rule was judged', []],
  ])('says so when there is nothing to fix: %s', (title, rows) => {
    const html = render(report(rows));
    expect(html).toContain(`<h1>${title}</h1>`);
    expect(ids(html)).toEqual(rows.length === 0 ? ['summary'] : ['summary', 'rules']);
  });

  it('draws the tally, without a part for a count of 0', () => {
    const html = section(render(report([
      failing('a'), failing('b'), row('c', 'pass', {}), row('d', 'skip', {}),
      failing('e', { accepted: { reason: 'r' } }),
    ])), 'summary');
    expect([...html.matchAll(/<span class="(\w+)" style="flex-grow:(\d+)">/g)].map((m) => [m[1], m[2]]))
      .toEqual([['fail', '2'], ['pass', '1'], ['skip', '1']]);
    expect(words(html)).toContain('🔴 2 fail 🟡 0 warn 🟢 1 pass ⚪ 1 skipped (does not apply, or no verdict) ☑️ 1 accepted');
    expect(words(render(report([])))).not.toContain('accepted');
  });

  it('gives each scanner a card, with a meter for a score only', () => {
    const html = section(render(report([])), 'summary');
    const [, level, score, none] = html.split('<article').map(words);
    expect(level).toContain('IsItAgentReady Level 3 Three Judged: 1 URL');
    expect(score).toContain('IsAgentReady 82 grade B Judged: site');
    expect(none).toContain('afdocs No score Judged: pages');
    expect(html.match(/class="meter"/g)).toHaveLength(1);
    expect(html).toContain('style="width:82%"');
  });

  it('says when a scanner was unavailable and which URLs did not answer', () => {
    const [first, second] = report([]).scanners;
    const html = render(report([], {
      scanners: [
        { ...first!, headline: null, scopeCount: 0, unanswered: [{ url: HOME, reason: 'HTTP 500' }] },
        { ...second!, available: false, reason: 'down', scope: null, headline: null },
      ],
    }));
    expect(html).toContain('Unavailable: down');
    expect(words(section(html, 'summary'))).toContain('No score The first URL did not answer.');
    expect(words(section(html, 'detail'))).toContain('URLs that did not answer https://example.com/ : HTTP 500');
  });

  it('says when a result is from an earlier scan', () => {
    const second = report([]).scanners[1]!;
    const card = words(section(render(report([], {
      scanners: [{ ...second, earlierScan: { at: '2026-12-30T09:54:52.427Z' } }],
    })), 'summary'));
    expect(card).toContain('Judged: site Not a new scan: the result is from 2026-12-30 09:54 UTC.');
    expect(render(report([]))).not.toContain('Not a new scan');
  });

  it('names the tool and the time in the footer', () => {
    expect(words(render(report([])).split('<footer>')[1]!))
      .toBe('agentic-rollcall 1.2.3 · 2026-12-29 01:02 UTC');
  });
});

describe('renderHtml: the sections', () => {
  it('lists the jobs, the first one open, with what each scanner says', () => {
    const jobs = [{ id: 'a', title: 'Do a' }, { id: 'b', title: 'Do b' }];
    const rules = [{ ...loadCatalog().rules[0]!, id: 'one', description: 'The goal.' }];
    const given = report([
      failing('low', { job: 'a', severity: 'low' }),
      row('one', 'fail', {
        isitagentready: found('pass'),
        isagentready: found('fail', { message: '' }),
        afdocs: found('fail', { link: 'https://a.test/check', pages: [at('a'), at('b', 'warn'), at('c', 'pass')] }),
      }, { job: 'b', severity: 'high', references: ['https://a.test/spec', 'https://a.test/check'] }),
    ]);
    const html = section(renderHtml(given, { detail: {}, catalog: { jobs, rules }, font: '' }), 'fix-first');
    const [, first, second] = html.split('<details');

    expect(first).toMatch(/^ class="job" open>/);
    expect(second).toMatch(/^ class="job">/);
    expect(words(`<${first}`)).toBe('1 Do b 🔴 High 1 rule 🔴 one title (high) The goal. IsAgentReady '
      + 'afdocs (1 of 3 pages fail, 1 of 3 pages warn): fail message Links: afdocs reference');
    expect(first!.match(/https:\/\/a\.test\/check/g)).toHaveLength(1);
    expect(words(`<${second}`)).toContain('2 Do a ⚪ Low 1 rule 🔴 low title (low)');
  });

  it('says why a rule of the accept file still fails', () => {
    const html = render(report([failing('one'), failing('two')], {
      acceptList: { unused: [], unmatchedPins: [
        { rule: 'one', scanner: 'afdocs', pinned: ['Old.'], current: 'New.' },
        { rule: 'one', scanner: 'afdocs', pinned: ['Old.'], current: '' },
        { rule: 'one', scanner: 'isagentready', pinned: [], current: 'Other.' },
      ] },
    }));
    expect(words(section(html, 'fix-first'))).toContain(
      'In the accept file, but the pin does not cover isagentready. Now: Other. '
      + 'In the accept file, but afdocs says something that is not pinned. '
      + 'Pinned: Old. Now: New. Now: (no message)',
    );
    expect(html.match(/In the accept file/g)).toHaveLength(2);
  });

  it('gives a page that fails many rules one row', () => {
    const rows = Array.from({ length: 10 }, (_, index) => failing(`r${index}`, {}, { pages: [at('')] }));
    const pages = render(report(rows)).split('id="pages"')[1]!.split('</section>')[0]!;
    expect(pages.match(/<tr>/g)).toHaveLength(2);   // the header and the page
    expect(pages.match(/<li>/g)).toHaveLength(10);
    expect(pages).toContain('1 page to fix');
    // the path alone would be one small stroke
    expect(pages).toContain('>https://example.com/</a>');
  });

  it('puts the pages with the most failures first, then the most warnings, then report order', () => {
    const html = render(report([
      row('one', 'warn', { afdocs: found('warn', { pages: [at('w1', 'warn'), at('w2', 'warn'), at('f1')] }) }),
      row('two', 'fail', { afdocs: found('fail', { pages: [at('w2', 'warn'), at('f2'), at('f1')] }) }),
      row('three', 'fail', { isitagentready: found('fail', { pages: [{ url: 'https://other.test/x', status: 'fail' }] }) }, {
        accepted: { reason: 'r' },
      }),
    ], { unmapped: [row('afdocs:x', 'warn', { afdocs: found('warn', { pages: [at('w3', 'warn')] }) })] }));
    const lines = section(html, 'pages').split('<tr>').slice(2).map(words);
    expect(lines).toEqual([
      '/f1 one title two title', '/f2 two title', 'https://other.test/x three title ☑️',
      '/w2 one title two title', '/w1 one title', '/w3 afdocs:x title',
    ]);
  });

  it('lists the warnings, the most severe first', () => {
    const html = section(render(report([
      row('minor', 'warn', { afdocs: found('warn') }, { severity: 'low' }),
      row('major', 'warn', { afdocs: found('warn', { pages: [at('a', 'pass'), at('b', 'pass')] }) }),
    ])), 'warnings');
    expect(words(html.slice(html.indexOf('<h2')))).toBe('2 warnings 🟡 major title (medium) afdocs: warn message '
      + '🟡 minor title (low) afdocs: warn message');
  });

  it('gives no severity for a rule that has none', () => {
    const html = render(report([row('one', 'warn', {}, { severity: null })]));
    expect(words(section(html, 'warnings')).endsWith('🟡 one title')).toBe(true);
  });

  it('shows the accepted rules with their reasons, and the entries not needed', () => {
    const html = render(report([
      failing('one', { accepted: { reason: 'On purpose.', messages: { afdocs: ['First.', ''] } }, references: ['https://a.test/spec'] }),
      failing('two', { accepted: { reason: 'Known.' } }),
      row('fine', 'pass', {}), row('idle', 'skip', {}),
    ], { acceptList: { unused: ['fine', 'idle'], unmatchedPins: [] } }));
    const text = words(section(html, 'accepted'));
    expect(text).toContain('2 accepted rules');
    expect(text).toContain('☑️ one title (medium) Reason: On purpose. 🔴 afdocs: First. (no message) Links: reference');
    expect(text).toContain('☑️ two title (medium) Reason: Known. 🔴 afdocs: fail message');
    expect(text).toContain('Not needed this run fine title passes now. If it keeps passing, remove it from the accept file. '
      + 'idle title was not judged this run, so its entry was not used.');
    expect(ids(html)).not.toContain('fix-first');
  });

  it('shows entries not needed when nothing was accepted', () => {
    const html = render(report([row('fine', 'pass', {})], { acceptList: { unused: ['fine'], unmatchedPins: [] } }));
    expect(words(section(html, 'accepted'))).toContain('0 accepted rules');
  });

  it('shows every scanner answer, the marks and the accepted rules', () => {
    const two = [at('a'), at('b'), at('c', 'pass')];
    const html = render(report([
      row('one', 'fail', { isitagentready: found('fail', { pages: two, mixed: true }), isagentready: found('error') }),
      row('two', 'fail', { isagentready: found('pass', { message: '' }), afdocs: found('fail') }, { flag: 'disagreement' }),
      failing('three', { accepted: { reason: 'r' } }),
      row('four', 'fail', { isagentready: found('pass'), afdocs: found('fail') }, { flag: 'scope-difference' }),
    ], { unmapped: [row('afdocs:x', 'pass', { afdocs: found('pass') }, { title: 'x' })] }));

    expect(section(html, 'rules')).toContain('<span class="mark">†</span>');
    for (const text of ['⚫', '2 of 3 pages', '☑️', '† means']) expect(section(html, 'rules')).toContain(text);
    expect(section(html, 'rules').match(/class="mark"/g)).toHaveLength(2);
    expect(words(section(html, 'disagreements'))).toContain('two title 🟢 IsAgentReady 🔴 afdocs: fail message');
    expect(words(section(html, 'unmapped'))).toContain('Unmapped checks');
    expect(words(section(html, 'unmapped'))).toContain('x 🟢');
  });

  it('folds the rules by category, open where one fails, failures first', () => {
    const html = section(render(report([
      row('a', 'pass', {}, { category: 'access' }),
      failing('b', { category: 'access', accepted: { reason: 'r' } }),
      row('c', 'pass', {}), row('d', 'skip', {}), failing('e', { accepted: { reason: 'r' } }),
      row('f', 'warn', {}), failing('g'),
    ])), 'rules');
    const [, access, content] = html.split('<details');

    expect(html).toContain('All 7 rules');
    expect(access).toMatch(/^ class="category">/);
    expect(content).toMatch(/^ class="category" open>/);
    expect(words(`<${content!.split('</summary>')[0]}`))
      .toBe('content 🟢 ⚪ ☑️ 🟡 🔴 1 fail, 1 warn, 1 pass, 1 skipped, 1 accepted');
    expect(words(`<${access!.split('</summary>')[0]}`)).toMatch(/0 fail, 0 warn, 1 pass, 0 skipped, 1 accepted$/);
    expect([...content!.matchAll(/<th scope="row">(\w) title/g)].map((m) => m[1])).toEqual(['g', 'f', 'e', 'c', 'd']);
  });

  it('names every dot for a screen reader', () => {
    const html = render(report([failing('a'), row('b', 'skip', { afdocs: found('error') })]));
    const dots = html.match(/<span[^>]*>(?:🟢|🟡|🔴|⚪|⚫|☑️)<\/span>/gu)!;
    expect(dots.length).toBeGreaterThan(5);
    for (const dot of dots) expect(dot).toMatch(/role="img" aria-label="(fail|warn|pass|skipped|error|accepted)"/);
  });

  it("writes each scanner's detail", () => {
    const html = render(report([]), {
      detail: {
        isitagentready: [{ kind: 'note', text: 'A note.' }],
        isagentready: [],
        afdocs: [
          { kind: 'table', heading: 'Scores', columns: ['Name', 'Links'], rows: [
            ['34/150', [{ label: 'spec', url: 'https://a.test/' }, { label: 'gone', url: 'nope' }]],
          ] },
          { kind: 'findings', heading: 'Diagnostics', items: [
            { severity: 'warning', message: 'm', resolution: 'r' }, { severity: 'info', message: 'n', resolution: '' },
          ] },
        ],
      },
    });
    expect(words(section(html, 'detail').slice(1))).toContain('Scanner detail IsItAgentReady A note. '
      + 'afdocs Scores Name Links 34/150 spec Diagnostics warning: m What to do: r info: n');
    expect(section(html, 'detail')).toContain('<th scope="col">Name</th>');
  });
});

it('keeps a scanner id out of the names it shows', () => {
  const id: ScannerId = 'isitagentready';
  expect(section(render(report([failing('a')])), 'rules')).not.toContain(`>${id}<`);
});

// a category clips what is outside its rounded corners, also the focus
// ring that the page draws around a control
it('draws the focus ring of a category inside it', () => {
  const html = render(report([failing('a')]));
  expect(html).toMatch(/\.category\{[^}]*overflow:hidden/);
  expect(html).toContain('.category>summary:focus-visible,.category>.scroll:focus-visible{outline-offset:-2px}');
});
