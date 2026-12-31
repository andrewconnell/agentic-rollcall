import { describe, expect, it } from 'vitest';
import { applyAcceptList } from '../../src/accept.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { loadFixes } from '../../src/fixes.ts';
import { escapeHtml, renderHtml } from '../../src/render/html.ts';
import { FINDINGS_STYLE } from '../../src/render/html-style.ts';
import { MESSAGE_CAP } from '../../src/render/markdown.ts';
import { fixPrompts, type JobPrompts } from '../../src/render/prompts.ts';
import type {
  CatalogRule, Cell, Detail, PageStatus, Report, Row, ScannerId, Status, Tally,
} from '../../src/types.ts';
import { JOBS, SOURCES } from '../stubs.ts';
import { addonReport, FIXES, mixedReport, OWN_SITE, ownReport, recorded } from './report-fixture.ts';

const HOSTILE = `</style><script>alert(1)</script>"'><img src=x onerror=alert(1)>`;
const OPTIONS = { detail: {}, catalog: loadCatalog(), font: '', prompts: [] as JobPrompts[] };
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

interface Given { detail?: Detail; rules?: CatalogRule[]; font?: string; prompts?: JobPrompts[] }

function render(given: Report, options: Given = {}): string {
  const { detail = {}, rules = [], font = '', prompts = [] } = options;
  return renderHtml(given, { detail, catalog: { jobs: JOBS, rules, sources: SOURCES }, font, prompts });
}

// the prompts that run.ts would build for a report
function promptsOf(given: Report, jobs = JOBS): JobPrompts[] {
  return fixPrompts(given, { catalog: { jobs, rules: [], sources: SOURCES }, fixes: FIXES });
}

// what a browser shows, and copies, for text that escapeHtml wrote
function unescapeHtml(value: string): string {
  const entities: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };
  return value.replace(/&(amp|lt|gt|quot|#39);/g, (found) => entities[found]!);
}

// every block of prompts, in page order
function blocks(html: string): Array<{ label: string; prompt: string }> {
  const found = /<details class="prompt"><summary(?: aria-label="[^"]*")?>([^<]*)<\/summary><pre>([^<]*)<\/pre><\/details>/g;
  return [...html.matchAll(found)].map(([, label, prompt]) => ({ label: label!, prompt: unescapeHtml(prompt!) }));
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

  // an entry may show markup as text, so what is in a prompt is left out
  it('loads nothing and runs nothing with the real prompts', () => {
    const given = recorded<Report>('report.json');
    const prompts = fixPrompts(given, { catalog: OPTIONS.catalog, fixes: loadFixes() });
    const html = renderHtml(given, { ...OPTIONS, prompts });
    expect(blocks(html).length).toBeGreaterThan(5);
    const markup = html.replace(/<pre>[^<]*<\/pre>/g, '<pre></pre>');
    expect(markup).toContain(`content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'"`);
    expect(markup).not.toMatch(/<(script|link|img|iframe)\b/i);
    expect(markup).not.toMatch(/\son[a-z]+=/i);
    expect(markup).not.toMatch(/="(javascript|data):/i);
    expect(markup).not.toContain('@import');
    expect(markup).not.toContain('url(');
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
    const html = renderHtml(given, { detail, catalog: { jobs: [job], rules, sources: SOURCES.map((source) => ({ ...source, title: HOSTILE })) }, font: '', prompts: [] });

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
    const html = section(renderHtml(given, { detail: {}, catalog: { jobs, rules, sources: SOURCES }, font: '', prompts: [] }), 'fix-first');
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

describe('renderHtml: the own scanner', () => {
  const { catalog } = OPTIONS;
  const title = (id: string) => catalog.rules.find((rule) => rule.id === id)!.title;
  const html = renderHtml(ownReport, OPTIONS);
  const snapshot = () => renderHtml(ownReport, { ...OPTIONS, prompts: fixPrompts(ownReport, { catalog, fixes: FIXES }) });
  const mixed = renderHtml(mixedReport, OPTIONS);
  const withOwn = (extra: Partial<NonNullable<Report['own']>>) =>
    renderHtml({ ...ownReport, own: { ...ownReport.own!, ...extra } }, OPTIONS);
  const NOTE = 'This run mixes Rollcall&#39;s own scanner with other scanners. The own scanner is meant to be run in their place, not beside them.';

  it('matches its snapshot', async () => {
    await expect(snapshot()).toMatchFileSnapshot('./__snapshots__/report-own.html');
  });

  it('has a card with the pages it judged and where', () => {
    const cards = html.split('<article').slice(1).map((card) => words(`<${card.split('</article>')[0]}`));
    expect(cards).toEqual(['Rollcall&#39;s own checks 4 pages Where: local, no URL is sent to a scanning service']);
  });

  it('gives the reason in the card when it was unavailable', () => {
    const scanners: Report['scanners'] = [
      { scanner: 'rollcall', available: false, reason: 'no page matches', scope: null, headline: null },
    ];
    expect(words(section(renderHtml({ ...ownReport, scanners }, OPTIONS), 'summary')))
      .toMatch(/own checks Unavailable: no page matches$/);
  });

  it('states the profiles, and mixes no other scanner in', () => {
    expect(section(html, 'summary')).toContain('Profiles: content, ecommerce. 12 rules are outside these profiles and were not run.');
    expect(section(withOwn({ profiles: 'all', leftOut: 0 }), 'summary')).toContain('>Profiles: all</p>');
    expect(html).not.toContain(NOTE);
  });

  it('says why no page was judged', () => {
    const unjudged = { url: 'https://a.test/', reason: 'redirects to <b>' };
    expect(section(withOwn({ unjudged }), 'summary'))
      .toContain('<p class="intro">No page was judged. https://a.test/: redirects to &lt;b&gt;</p>');
  });

  it('says how many pages are past max-pages', () => {
    expect(section(withOwn({ pages: 4, dropped: 3 }), 'summary'))
      .toContain('<p class="intro">3 pages are past max-pages (4) and were not scanned.</p>');
    expect(html).not.toContain('max-pages');
  });

  it('folds the excluded rules and those not checked, by reason', () => {
    const [, excluded, notChecked] = section(html, 'not-run').split('<details').map((part) => words(`<${part}`));
    expect(excluded).toContain(`1 rule Rule Reason ${title('sitemap')} The build adds the sitemap when it deploys.`);
    for (const line of [
      `needs the public site ${title('https')}`, `needs a browser ${title('keyboard-access')}`,
      `needs a hosted service ${title('ai-citations')}`,
      `not checked yet ${title('content-dates')} ${title('agent-checkout')}`,
    ]) expect(notChecked).toContain(line);
    expect(words(section(html, 'not-run'))).toMatch(/Not needed this run &#39;mcp-server-card&#39; is excluded, but the profiles already leave it out$/);
  });

  it('leaves the section out when every rule has a verdict', () => {
    const own = { ...ownReport.own!, excluded: [], notChecked: [], unusedExclusions: [] };
    const rows = ownReport.rows.filter(({ ruleId }) => ruleId !== 'robots-txt');
    expect(ids(renderHtml({ ...ownReport, rows, own }, OPTIONS))).not.toContain('not-run');
    expect(ids(render(report([failing('one')])))).not.toContain('not-run');
  });

  it('keeps a hostile reason as text', () => {
    const page = withOwn({ excluded: [{ rule: 'https', reason: `a & b ${HOSTILE}` }] });
    expect(page).not.toContain('<script>');
    expect(section(page, 'not-run')).toContain(
      '<td>a &amp; b &lt;/style&gt;&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&gt;&lt;img src=x onerror=alert(1)&gt;</td>',
    );
  });

  it('lists the site checks that ended in an error, with why', () => {
    const last = section(html, 'not-run').split('<details').at(-1)!;
    expect(words(`<${last}`)).toContain(`Could not be checked The check ended in an error 1 rule Rule Why ${title('robots-txt')} no answer within 20 seconds`);
    const rows = ownReport.rows.filter(({ ruleId }) => ruleId !== 'robots-txt');
    expect(section(renderHtml({ ...ownReport, rows }, OPTIONS), 'not-run')).not.toContain('Could not be checked');
    expect(ids(render(report([row('one', 'skip', { afdocs: found('error') })])))).not.toContain('not-run');
  });

  it('names the matching checks of the other scanners under a failure and a warning', () => {
    expect(section(html, 'fix-first')).toMatch(/<p>See also: IsAgentReady \([^)]+\)<\/p>/);
    expect(section(html, 'warnings')).toMatch(/<p>See also: afdocs \([^)]+\)<\/p>/);
    const rules = catalog.rules.map((rule) => ({ ...rule, checks: {} }));
    expect(renderHtml(ownReport, { ...OPTIONS, catalog: { ...catalog, rules } })).not.toContain('See also');
  });

  it('names the matching ids of an add-on after those of the scanners', () => {
    const checks = { ahrefs: ['some issue'], afdocs: ['a-check'] };
    const rules = catalog.rules.map((rule) => ({ ...rule, checks }));
    expect(renderHtml(ownReport, { ...OPTIONS, catalog: { ...catalog, rules } }))
      .toContain('See also: afdocs (a-check), Ahrefs (some issue)');
  });

  it('says under the goal how its check judges the rule, and only where it judged', () => {
    const rules = catalog.rules.map((rule) => ({ ...rule, judging: 'More than <10> fail.' }));
    const told = (report: Report) => renderHtml(report, { ...OPTIONS, catalog: { ...catalog, rules } })
      .match(/<p class="goal">.*<\/p>\n<p class="goal">How Rollcall judges it: More than &lt;10&gt; fail\.<\/p>/g) ?? [];
    expect(told(ownReport)).toHaveLength(2);
    expect(told(mixedReport)).toHaveLength(2);
    expect(told(recorded<Report>('report.json'))).toEqual([]);
    expect(html).not.toContain('How Rollcall judges it');          // neither rule states it
  });

  it('has one column, and says beside a dot which pages could not be checked', () => {
    const rules = section(html, 'rules');
    expect(rules).toContain('<th scope="col">Rule</th><th scope="col">Result</th></tr>');
    expect(words(rules)).toContain(`${title('document-title')} 🟢 · 1 page could not be checked`);
    expect(words(rules)).toContain(`${title('image-alt-text')} 🔴 2 of 4 pages · 1 page could not be checked`);
    expect(words(rules)).not.toMatch(/afdocs|†/);
  });

  it('has no section about other scanners', () => {
    expect(ids(html)).toEqual(['summary', 'fix-first', 'pages', 'warnings', 'not-run', 'rules']);
  });

  it('lists the pages it could not check after the pages to fix', () => {
    const pages = section(html, 'pages');
    const lines = pages.split('<tr>').slice(1).map(words);
    expect(pages).toContain('<h2>2 pages to fix, 1 could not be checked</h2>');
    expect(lines[0]).toBe('Page Fails Warns Could not be checked');
    expect(lines.at(-1)).toBe(`/gone the page answered 404 ${title('document-title')} ${title('image-alt-text')}`);
    expect(pages).toContain(`href="${OWN_SITE}gone"`);
  });

  it('says only what could not be checked when no page is to fix', () => {
    const rows = ownReport.rows.filter(({ ruleId }) => ruleId === 'document-title');
    expect(section(renderHtml({ ...ownReport, rows }, OPTIONS), 'pages')).toContain('<h2>1 page could not be checked</h2>');
  });

  it('groups the rules of a page by why they could not be checked', () => {
    const gone = (reason: string) => ({ rollcall: found('error', { pages: [{ ...at('a', 'error'), reason }] }) });
    const pages = section(render(report([
      row('one', 'skip', gone('<b>404')), row('two', 'skip', gone('broke')), row('three', 'skip', gone('<b>404')),
    ])), 'pages');
    expect(words(pages)).toContain('/a &lt;b&gt;404 one title three title broke two title');
  });

  it('adds no words when a page to fix is also one it could not check', () => {
    const pages = section(render(report([
      row('one', 'fail', { rollcall: found('fail', { pages: [at('a')] }) }),
      row('two', 'pass', { rollcall: found('pass', { pages: [at('a', 'error')] }) }),
    ])), 'pages');
    expect(pages).toContain('<h2>1 page to fix</h2>');
    expect(words(pages)).toContain('/a one title two title');
  });

  it('names the entries of the accept file whose rules it did not run', () => {
    const accepted = applyAcceptList(ownReport, [{ rule: 'https', reason: 'x', pin: null }], new Map());
    expect(words(section(renderHtml(accepted, OPTIONS), 'accepted')))
      .toContain(`${title('https')} was not judged this run, so its entry was not used.`);
  });

  it('is one more column beside another scanner, with a note at the top', () => {
    expect(section(mixed, 'summary')).toContain(NOTE);
    expect(section(mixed, 'summary')).toContain('were not run by Rollcall&#39;s own scanner.');
    expect(section(mixed, 'not-run')).toContain('<h2>Not judged by Rollcall\'s own scanner</h2>');
    expect(section(mixed, 'rules')).toContain(
      ['Rule', 'IsItAgentReady', 'IsAgentReady', 'afdocs', 'Rollcall'].map((name) => `<th scope="col">${name}</th>`).join(''),
    );
    expect(mixed).not.toContain('See also');
  });
});

describe('renderHtml: add-ons', () => {
  const page = (given: Report) => renderHtml(given, OPTIONS);
  const [block] = addonReport.addons!;
  const withBlock = (over: Partial<typeof block>, given: Report = addonReport): Report =>
    ({ ...given, addons: [{ ...block!, ...over }] });
  const NOTE = "Ahrefs (as of Ahrefs&#39; last crawl): ";
  const accept = (given: Report) => applyAcceptList(given, [{ rule: 'image-alt-text', reason: 'x', pin: null }], new Map());
  const without = ({ addons: _addons, ...given }: Report): Report => given;
  const card = (given: Report) => words(section(page(given), 'summary').split('<article').at(-1)!);

  // all that findings add to the page, taken out again
  const stripped = (html: string) => html
    .replace(FINDINGS_STYLE, '')
    .replace(/<section id="addon-[^]*?<\/section>\n/g, '')
    .replace(/\n<article class="card">\n<h2><a href="https:\/\/ahrefs[^]*?<\/article>/g, '')
    .replace(/<p>Ahrefs(?: \(as of|:)[^\n]*<\/p>\n/g, '');

  it('has a card that says how many findings there are, and why there may be more', () => {
    expect(card(addonReport)).toContain("Ahrefs 7 findings, as of Ahrefs&#39; last crawl; in no count");
    expect(card(withBlock({ findings: [], note: 'may be <cut>' })))
      .toContain("No findings, as of Ahrefs&#39; last crawl. Note: may be &lt;cut&gt;");
    expect(card(withBlock({ available: false, reason: '<b>no</b> key', asOf: null, findings: [] })))
      .toContain('Ahrefs Unavailable: &lt;b&gt;no&lt;/b&gt; key');
  });

  it('says a finding under its rule, below what the scanner said', () => {
    const line = `${NOTE}Images without a text (Error, crawled: 12)</p>`;
    expect(section(page(addonReport), 'fix-first')).toMatch(/<b>Rollcall[^\n]*\n<p>Ahrefs \(as of/);
    expect(section(page(addonReport), 'fix-first')).toContain(line);
    expect(section(page(addonReport), 'warnings')).toContain(`${NOTE}Index file is incomplete (Warning, crawled: 1)</p>`);
    expect(section(page(accept(addonReport)), 'accepted')).toContain(line);
    expect(section(page({ ...mixedReport, addons: addonReport.addons! }), 'fix-first')).toContain(line);
  });

  it('folds the findings into two sections around the rules', () => {
    const html = page({ ...addonReport, unmapped: [row('afdocs:x', 'pass', { afdocs: found('pass') })] });
    expect(ids(html)).toEqual([
      'summary', 'fix-first', 'pages', 'warnings', 'not-run', 'addon-ahrefs', 'rules', 'unmapped', 'addon-ahrefs-unmapped',
    ]);
    const mapped = words(section(html, 'addon-ahrefs'));
    expect(mapped).toContain("Findings of Ahrefs From Ahrefs, as of Ahrefs&#39; last crawl, not of this scan. A finding changes no result and is in no count.");
    expect(mapped).toContain('6 findings Rule Finding Level crawled This scan');
    expect(mapped).toContain('Page is not cited Warning 14 not judged: needs a hosted service');
    expect(section(html, 'addon-ahrefs')).not.toContain('class="dot"');
    expect(words(section(html, 'addon-ahrefs-unmapped'))).toContain('1 finding Finding Level crawled &lt;img src=x&gt; | [a](javascript:x) ##[error] Error 5');
    expect(ids(page(withBlock({ findings: [] })))).not.toContain('addon-ahrefs');
    expect(ids(page(withBlock({ findings: block!.findings.slice(-1) })))).not.toContain('addon-ahrefs');
  });

  it.each<[string, (given: Report) => Report]>([
    ['a run', (given) => given],
    ['a run with an accepted rule', accept],
    ['a mixed run', (given) => ({ ...mixedReport, ...(given.addons && { addons: given.addons }) })],
  ])('changes nothing else of the page of %s', (_name, of) => {
    const plain = page(of(ownReport));
    const many = Array.from({ length: 300 }, () => block!.findings[0]!);
    for (const given of [addonReport, withBlock({ findings: many }), withBlock({ available: false, reason: 'x', asOf: null, findings: [] })]) {
      expect(page(of(given))).not.toBe(plain);
      expect(stripped(page(of(given)))).toBe(plain);
    }
    expect(page(without(of(addonReport)))).toBe(plain);
  });

  it('has the same elements and attributes for hostile text as for harmless text', () => {
    const shown = (text: string) => {
      const finding = { ...block!.findings[0]!, id: text, message: text, level: text, countField: text };
      return page(withBlock({ asOf: text, note: text, findings: [finding, { ...finding, rule: null }] }));
    };
    const tags = (html: string) => html.match(/<[^>]*>/g);
    expect(tags(shown(`${HOSTILE}\u202E</td></section><!--`))).toEqual(tags(shown('text')));
    expect(shown('a\u202Eb')).not.toContain('\u202E');
  });

  it('has styles for the findings only on a page that shows some', () => {
    expect(page(addonReport)).toContain(`${FINDINGS_STYLE}</style>`);
    for (const given of [ownReport, recorded<Report>('report.json'), withBlock({ findings: [] })]) {
      expect(page(given)).not.toContain('addon-');
    }
  });

  it('names a text that is empty, and leaves out a level that is none', () => {
    const html = page(withBlock({ findings: [{ ...block!.findings[0]!, message: '\u200B', level: null }] }));
    expect(words(section(html, 'addon-ahrefs'))).toContain('Images have a text alternative (none) 12 fails');
  });

  it('writes the reason of a skipped check as text', () => {
    const rows = addonReport.rows.map((one) => (one.ruleId === 'document-title'
      ? { ...one, verdict: 'skip' as const, cells: { rollcall: found('skip', { message: HOSTILE }) } } : one));
    expect(section(page({ ...addonReport, rows }), 'addon-ahrefs')).toContain('<td>not judged: skipped: &lt;/style&gt;&lt;script&gt;');
  });

  it('shows the first findings of very many, and how many there are', () => {
    const many = (rule: string | null) => Array.from({ length: 100_000 }, () => ({ ...block!.findings[0]!, rule }));
    const html = page(withBlock({ findings: [...many('image-alt-text'), ...many(null)] }));
    for (const id of ['addon-ahrefs', 'addon-ahrefs-unmapped']) {
      expect(words(section(html, id))).toContain('The first 100 are shown, and 99900 more are in report.json.');
      expect(section(html, id)).toContain('100000 findings');
      expect(section(html, id).match(/<tr>/g)).toHaveLength(101);
    }
    expect(section(html, 'fix-first')).toContain('<p>Ahrefs: 99990 more findings for this rule are in report.json</p>');
  });
});

describe('renderHtml: prompts beside add-ons', () => {
  const catalog = loadCatalog();
  const page = (given: Report) => renderHtml(given, { ...OPTIONS, prompts: fixPrompts(given, { catalog, fixes: FIXES }) });
  const promptBlocks = (html: string) => html.match(/<details class="prompt">[^]*?<\/details>/g)!;
  // a finding for every rule, so that each rule with a prompt has both
  const [block] = addonReport.addons!;
  const everywhere = (given: Report): Report => ({
    ...given,
    addons: [{ ...block!, findings: [...given.rows.map(({ ruleId }) => ({ ...block!.findings[0]!, rule: ruleId })), ...block!.findings] }],
  });

  it.each<[string, Report]>([['an own run', ownReport], ['a mixed run', mixedReport]])(
    'keeps every prompt block of %s as it is without findings',
    (_name, without) => {
      const plain = promptBlocks(page(without));
      expect(plain.length).toBeGreaterThan(1);
      expect(promptBlocks(page(everywhere(without)))).toEqual(plain);
    },
  );

  it('says a finding before the prompt of its rule, and not in it', () => {
    const html = page(everywhere(ownReport));
    for (const id of ['fix-first', 'warnings']) {
      expect(section(html, id)).toMatch(/<p>Ahrefs \(as of[^]*<details class="prompt">/);
    }
    expect(promptBlocks(html).join('')).not.toContain('Ahrefs');
    for (const id of ['addon-ahrefs', 'addon-ahrefs-unmapped']) {
      expect(section(html, id)).not.toBe('');
      expect(section(html, id)).not.toContain('class="prompt"');
    }
  });

  it('shares no id and no accessible name between the two', () => {
    const html = page(everywhere(ownReport));
    const all = [...html.matchAll(/\sid="([^"]*)"/g)].map(([, id]) => id);
    expect(new Set(all).size).toBe(all.length);
    expect(promptBlocks(html).join('')).not.toMatch(/\sid="/);

    const names = (part: string) => [
      ...[...part.matchAll(/aria-label="([^"]*)"/g)].map(([, name]) => name!),
      ...[...part.matchAll(/<(h2|summary)>([^]*?)<\/\1>/g)].map(([, , name]) => words(name!)),
    ];
    const regions = [...html.matchAll(/role="region" aria-label="([^"]*)"/g)].map(([, name]) => name);
    expect(regions).toEqual(expect.arrayContaining(['Findings by rule', 'Findings without a rule']));
    expect(new Set(regions).size).toBe(regions.length);
    const ofPrompts = names(promptBlocks(html).join(''));
    const ofAddons = names(section(html, 'addon-ahrefs') + section(html, 'addon-ahrefs-unmapped'));
    expect(new Set(ofPrompts).size).toBe(ofPrompts.length);
    expect(ofAddons).toContain('Findings of Ahrefs');
    expect(ofPrompts.filter((name) => ofAddons.includes(name))).toEqual([]);
  });
});

describe('renderHtml: the prompts', () => {
  const textsOf = (prompts: JobPrompts[]) => prompts.flatMap(({ rules }) => rules);

  it('gives a failing rule and a warning one closed block each, with the whole prompt', () => {
    const references = Array.from({ length: 40 }, (_, index) => `https://a.test/spec-${index}?a=1&b='2'`);
    const given = report([failing('one', { references }), row('two', 'warn', { afdocs: found('warn') })]);
    const prompts = promptsOf(given);
    const [one, two] = textsOf(prompts).map(({ text }) => text);
    expect(one!.length).toBeGreaterThan(MESSAGE_CAP);
    const html = render(given, { prompts });
    const alone = { label: 'Prompt to fix this rule', prompt: one };
    expect(blocks(section(html, 'fix-first')).at(-1)).toEqual(alone);
    expect(blocks(section(html, 'warnings'))).toEqual([{ label: 'Prompt to fix this rule', prompt: two }]);
    expect(html).not.toMatch(/<details class="prompt" /);
    // last in its item
    expect(section(html, 'warnings')).toMatch(/<\/pre><\/details>\n<\/div><\/div>/);
  });

  it('names the rule in the accessible name of its block, after the words that it shows', () => {
    const given = report([failing('one', { title: 'Say "x" & <y>' }), row('two', 'warn', { afdocs: found('warn') })]);
    const html = render(given, { prompts: promptsOf(given) });
    expect(section(html, 'fix-first')).toContain(
      '<summary aria-label="Prompt to fix this rule: Say &quot;x&quot; &amp; &lt;y&gt;">Prompt to fix this rule</summary>',
    );
    expect(section(html, 'warnings')).toContain('<summary aria-label="Prompt to fix this rule: two title">');
  });

  it('gives a job of several rules one block before them, and a job of one rule none', () => {
    const jobs = [{ id: 'a', title: 'Do a' }, { id: 'b', title: 'Do b' }];
    const given = report([
      failing('one', { job: 'a', severity: 'high' }), failing('two', { job: 'a' }), failing('three', { job: 'b' }),
    ]);
    const prompts = promptsOf(given, jobs);
    const html = section(renderHtml(given, { ...OPTIONS, catalog: { jobs, rules: [], sources: SOURCES }, prompts }), 'fix-first');
    const [, first, second] = html.split('<details class="job"');
    expect(first).toMatch(/<\/summary>\n<details class="prompt"><summary aria-label="Prompt to fix the whole job \(2 rules\): Do a">Prompt to fix the whole job \(2 rules\)<\/summary>/);
    expect(blocks(first!)).toHaveLength(3);
    expect(blocks(first!)[0]!.prompt).toBe(prompts[0]!.text);
    expect(blocks(second!).map(({ label }) => label)).toEqual(['Prompt to fix this rule']);
  });

  it('gives no two blocks of the same kind and size the same accessible name', () => {
    const jobs = [{ id: 'a', title: 'Do "a"' }, { id: 'b', title: 'Do b' }];
    const given = report(['a', 'b'].flatMap((job) => [failing(`${job}-one`, { job }), failing(`${job}-two`, { job })]));
    const html = renderHtml(given, { ...OPTIONS, catalog: { jobs, rules: [], sources: SOURCES }, prompts: promptsOf(given, jobs) });
    const names = [...html.matchAll(/<details class="prompt"><summary aria-label="([^"]*)">/g)].map(([, name]) => name);
    expect(names).toHaveLength(6);
    expect(new Set(names).size).toBe(6);
    expect(names).toContain('Prompt to fix the whole job (2 rules): Do &quot;a&quot;');
  });

  it('says that a job block includes warnings, which Fix first does not count', () => {
    const given = report([failing('one'), row('two', 'warn', { afdocs: found('warn') })]);
    const html = section(render(given, { prompts: promptsOf(given) }), 'fix-first');
    expect(html).toContain('>Prompt to fix the whole job (2 rules, warnings included)</summary>');
    expect(html).toContain('<span class="tag">1 rule</span>');
  });

  it('has no block for a job with warnings only', () => {
    const given = report([row('one', 'warn', { afdocs: found('warn') }), row('two', 'warn', { afdocs: found('warn') })]);
    const html = render(given, { prompts: promptsOf(given) });
    expect(blocks(html).map(({ label }) => label)).toEqual(['Prompt to fix this rule', 'Prompt to fix this rule']);
  });

  it('has no block for a rule without a prompt, an accepted rule or the other sections', () => {
    const given = report([
      failing('one'), failing('two'), failing('three', { accepted: { reason: 'r' } }),
      row('four', 'pass', {}),
    ], { unmapped: [row('afdocs:x', 'fail', { afdocs: found('fail') })] });
    expect(render(given)).not.toContain('class="prompt"');
    const prompts = promptsOf(given).map((job) => ({ ...job, rules: job.rules.slice(0, 1) }));
    const html = render(given, { prompts });
    expect(blocks(section(html, 'fix-first')).map(({ label }) => label))
      .toEqual(['Prompt to fix the whole job (1 rule)', 'Prompt to fix this rule']);
    for (const id of ['accepted', 'rules', 'pages', 'unmapped']) expect(section(html, id)).not.toContain('class="prompt"');
  });

  it('keeps a hostile message and page address as text inside the block', () => {
    const hostile = `</pre><script>alert(1)</script></details><!-- ]]> <b unclosed &lt;already&gt; &amp; "q" 'a'`;
    const given = report([failing('one', {}, {
      message: hostile, pages: [{ url: `${HOME}${hostile}`, status: 'fail' }],
    })]);
    const prompts = promptsOf(given);
    const written = textsOf(prompts)[0]!.text;
    expect(written).toContain(`afdocs, fail: ${hostile}`);   // not cut, not decoded
    const html = render(given, { prompts });
    expect(blocks(section(html, 'fix-first'))).toEqual([{ label: 'Prompt to fix this rule', prompt: written }]);
    expect(html).not.toMatch(/<script|<!--|\]\]>|<b unclosed/i);
    expect(html).toContain('&amp;lt;already&amp;gt;');
    expect(html.match(/<pre>/g)).toHaveLength(1);
    expect(html.match(/<\/pre>/g)).toHaveLength(1);
  });

  it('shows a prompt that wraps, selects with one click and is not printed', () => {
    const html = render(report([]));
    const style = html.split('<style>')[1]!.split('</style>')[0]!;
    expect(style).toMatch(/\.prompt pre\{[^}]*white-space:pre-wrap;[^}]*-webkit-user-select:all;user-select:all\}/);
    expect(style).not.toMatch(/\.prompt pre\{[^}]*(height|overflow:)/);
    expect(style).toMatch(/\.job>\.rule,\.job>\.prompt\{margin:0 24px 0 72px\}/);
    expect(style).toMatch(/\.job>\.rule,\.job>\.prompt\{margin:0 16px\}/);
    expect(style.split('@media print{')[1]).toContain('.prompt{display:none}');
  });
});
