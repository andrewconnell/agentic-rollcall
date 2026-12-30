// The full report as one HTML page that needs nothing else: no script, no
// request, its styles and font inside. Pure functions, no I/O. Every text
// that comes from a scanner, a URL or a file goes through `text` or
// `escapeHtml`, and every link through `webUrl`.
import { isProblem, minute, RANK } from '../adapters/shared.ts';
import { pageKey } from '../consolidate.ts';
import { bySeverity, jobsOf, type OpenJob } from '../jobs.ts';
import { DEFAULT_SCANNERS, SCANNER_IDS } from '../types.ts';
import type {
  Catalog, Cell, Detail, DetailBlock, DetailCell, Report, Row, ScannerId, Status,
} from '../types.ts';
import { STYLE } from './html-style.ts';
import { shorten, webUrl } from './markdown.ts';
import {
  badPages, brokenPins, cellsOf, count, DOTS, earlierWords, firstUrlMissing, headingWords, legend,
  linksOf, marked, SCANNERS, scopeWords, SEVERITY_WORDS, unusedEntries,
} from './scorecard.ts';

export interface HtmlOptions {
  detail: Detail;
  catalog: Pick<Catalog, 'jobs' | 'rules'>;
  font: string;             // base64 of the woff2 file, '' for none
}

// the only things the page may use are what is written in it
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'";

const ENTITIES: Record<string, string> = {
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
};

const DOT_WORDS: Record<Status, string> = {
  pass: 'pass', warn: 'warn', fail: 'fail', skip: 'skipped', error: 'error',
};

/** Text that is safe in an element and in a quoted attribute. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (found) => ENTITIES[found]!);
}

// a message at a length a person reads, cut before it is escaped
function text(value: string): string {
  return escapeHtml(shorten(value));
}

function quoted(message: string): string {
  return message.trim() === '' ? '(no message)' : text(message);
}

// A link, or the text alone when `url` is not a web address.
function anchor(label: string, url: string): string {
  const href = webUrl(url);
  return href === null ? text(label) : `<a href="${escapeHtml(href)}">${text(label)}</a>`;
}

function symbol(sign: string, word: string, title = ''): string {
  const tip = title === '' ? '' : ` title="${text(title)}"`;
  return `<span class="dot" role="img" aria-label="${word}"${tip}>${sign}</span>`;
}

function dot(status: Status): string {
  return symbol(DOTS[status], DOT_WORDS[status]);
}

const ACCEPTED = symbol('☑️', 'accepted');

function list(items: string[]): string {
  return items.length === 0 ? '' : `<ul>\n${items.map((item) => `<li>${item}</li>`).join('\n')}\n</ul>`;
}

// `rows` hold markup, `label` and `columns` plain text. The box scrolls
// when the table is wider than the screen, so a keyboard must reach it.
function table(label: string, columns: string[], rows: string[][]): string {
  const head = columns.map((column) => `<th scope="col">${text(column)}</th>`).join('');
  const body = rows.map(([first, ...rest]) =>
    `<tr><th scope="row">${first}</th>${rest.map((value) => `<td>${value}</td>`).join('')}</tr>`);
  return [
    `<div class="scroll" role="region" aria-label="${text(label)}" tabindex="0">`,
    `<table>\n<thead><tr>${head}</tr></thead>\n<tbody>`, ...body, '</tbody>\n</table>\n</div>',
  ].join('\n');
}

// Nothing when `parts` is empty. `title` is markup.
function section(id: string, title: string, parts: string[]): string[] {
  if (parts.length === 0) return [];
  return [`<section id="${id}">\n<h2>${title}</h2>\n${parts.join('\n')}\n</section>`];
}

function scannerCard(report: Report, scanner: Report['scanners'][number]): string {
  const { name, site } = SCANNERS[scanner.scanner];
  const { headline } = scanner;
  const lines = [`<h2>${anchor(name, site)}</h2>`];
  if (!scanner.available) {
    lines.push(`<p>Unavailable: ${text(scanner.reason!)}</p>`);
  } else {
    if (firstUrlMissing(report, scanner)) {
      lines.push('<p class="figure">No score</p>', '<p>The first URL did not answer.</p>');
    } else if (headline === null) {
      lines.push('<p class="figure">No score</p>');
    } else if (headline.kind === 'level') {
      lines.push(`<p class="figure">Level ${headline.level}</p>`, `<p>${text(headline.name)}</p>`);
    } else {
      const width = Math.min(100, Math.max(0, headline.score));
      lines.push(
        `<p class="figure">${headline.score} <small>grade ${text(headline.grade)}</small></p>`,
        `<div class="meter"><span style="width:${width}%"></span></div>`,
      );
    }
    lines.push(`<p>Judged: ${scopeWords(report, scanner)}</p>`);
    const earlier = earlierWords(scanner);
    if (earlier !== null) lines.push(`<p><b>${earlier.lead}</b> ${earlier.rest}</p>`);
  }
  return `<article class="card">\n${lines.join('\n')}\n</article>`;
}

function summary(report: Report, open: OpenJob[]): string {
  const { tally, target } = report;
  const { what, jobs } = headingWords(report, open);
  const accepted = tally.accepted ?? 0;
  const parts = (['fail', 'warn', 'pass', 'skip'] as const)
    .filter((status) => tally[status] > 0)
    .map((status) => `<span class="${status}" style="flex-grow:${tally[status]}"></span>`);
  const legends = [
    `${dot('fail')} <b>${tally.fail}</b> fail`,
    `${dot('warn')} <b>${tally.warn}</b> warn`,
    `${dot('pass')} <b>${tally.pass}</b> pass`,
    `${dot('skip')} <b>${tally.skip}</b> skipped (does not apply, or no verdict)`,
    ...(accepted > 0 ? [`${ACCEPTED} <b>${accepted}</b> accepted`] : []),
  ];
  return [
    '<section id="summary">',
    `<p class="target">Rollcall for Agent Readiness: ${anchor(target.primary, target.primary)}</p>`,
    `<h1>${what}${jobs}</h1>`,
    '<div class="card tally">',
    // the list below says the same
    ...(parts.length === 0 ? [] : [`<div class="bar" aria-hidden="true">${parts.join('')}</div>`]),
    list(legends),
    '</div>',
    `<div class="cards">\n${report.scanners.map((scanner) => scannerCard(report, scanner)).join('\n')}\n</div>`,
    '</section>',
  ].join('\n');
}

function severity({ severity: found }: Row): string {
  return found === null ? '' : ` <small>(${found})</small>`;
}

function links(row: Row, cells: Array<[ScannerId, Cell]>): string[] {
  const found = linksOf(row, cells).map(({ label, href }) => anchor(label, href));
  return found.length === 0 ? [] : [`<p class="links">Links: ${found.join(' ')}</p>`];
}

// which of the pages a scanner tested are bad, when it tested several
function pageCounts({ pages, testedPages, failingPages }: Cell): string {
  if (testedPages <= 1) return '';
  const warned = pages.filter((page) => page.status === 'warn').length;
  const counts = [
    ...(failingPages > 0 ? [`${failingPages} of ${testedPages} pages fail`] : []),
    ...(warned > 0 ? [`${warned} of ${testedPages} pages warn`] : []),
  ];
  return counts.length === 0 ? '' : ` (${counts.join(', ')})`;
}

// a scanner's name and what it said; `counts` is ours
function said(id: ScannerId, message: string, counts = ''): string {
  const lead = `${SCANNERS[id].name}${counts}`;
  return message.trim() === '' ? `<b>${lead}</b>` : `<b>${lead}:</b> ${text(message)}`;
}

function item(sign: string, row: Row, lines: string[]): string {
  return [
    `<div class="rule">${sign}<div>`,
    `<p class="title"><b>${text(row.title)}</b>${severity(row)}</p>`,
    ...lines,
    '</div></div>',
  ].join('\n');
}

// One rule that fails or warns.
function problem(report: Report, row: Row, verdict: 'fail' | 'warn', rules: Catalog['rules']): string {
  const cells = cellsOf(row).filter(([, found]) => found.status === verdict);
  const goal = rules.find(({ id }) => id === row.ruleId)?.description;
  return item(dot(verdict), row, [
    ...(goal === undefined ? [] : [`<p class="goal">${text(goal)}</p>`]),
    ...cells.map(([id, found]) => `<p>${said(id, found.message, pageCounts(found))}</p>`),
    ...brokenPins(report, row).map(({ why, pinned, current }) => `<p>${text(why)}</p>\n${list([
      ...pinned.map((message) => `Pinned: ${quoted(message)}`),
      ...current.map((message) => `Now: ${quoted(message)}`),
    ])}`),
    ...links(row, cells),
  ]);
}

function fixFirst(report: Report, open: OpenJob[], rules: Catalog['rules']): string[] {
  const jobs = open.map(({ title, severity: worst, rows }, index) => [
    `<details class="job"${index === 0 ? ' open' : ''}>`,
    `<summary><span class="number">${index + 1}</span> <span class="name">${text(title)}</span>`,
    `<span class="tag ${worst}">${SEVERITY_WORDS[worst]}</span> <span class="tag">${count(rows.length, 'rule')}</span></summary>`,
    ...rows.map((row) => problem(report, row, 'fail', rules)),
    '</details>',
  ].join('\n'));
  return section('fix-first', 'Fix first', jobs.length === 0 ? [] : [
    '<p class="intro">Each job is one piece of work that fixes the rules inside it. Open a job to see them.</p>',
    `<div class="jobs">\n${jobs.join('\n')}\n</div>`,
  ]);
}

// A page of the scanned site by its path, any other and the home page by
// its address.
function pageLabel(report: Report, url: string): string {
  const page = URL.parse(url);
  const home = URL.parse(report.target.primary);
  if (webUrl(url) === null || page!.origin !== home?.origin) return url;
  const path = `${page!.pathname}${page!.search}${page!.hash}`;
  return path === '/' ? url : path;
}

// Each bad page once, with every rule that is not green on it.
function pages(report: Report): string[] {
  const found = new Map<string, { url: string; fail: Row[]; warn: Row[] }>();
  for (const row of [...report.rows, ...report.unmapped]) {
    for (const { url, status } of badPages(row)) {
      const page = found.get(pageKey(url)) ?? { url, fail: [], warn: [] };
      found.set(pageKey(url), page);
      page[status === 'fail' ? 'fail' : 'warn'].push(row);
    }
  }
  const names = (rows: Row[]): string => list(rows.map(
    (row) => `${text(row.title)}${row.accepted === undefined ? '' : ` ${ACCEPTED}`}`,
  ));
  const rows = [...found.values()]
    .sort((a, b) => b.fail.length - a.fail.length || b.warn.length - a.warn.length)
    .map(({ url, fail, warn }) => [anchor(pageLabel(report, url), url), names(fail), names(warn)]);
  return section('pages', `${count(rows.length, 'page')} to fix`, rows.length === 0 ? [] : [
    '<p class="intro">Every page that a scanner failed or warned about, once each.</p>',
    table('Pages to fix', ['Page', 'Fails', 'Warns'], rows),
  ]);
}

function warnings(report: Report, rules: Catalog['rules']): string[] {
  const rows = bySeverity(
    report.rows.filter((row) => row.verdict === 'warn' && row.accepted === undefined),
  );
  return section('warnings', count(rows.length, 'warning'), rows.length === 0 ? [] : [
    `<div class="columns">\n${rows.map((row) => problem(report, row, 'warn', rules)).join('\n')}\n</div>`,
  ]);
}

// Every message, because a new cause must show also when it has no pin.
function acceptedItem(row: Row): string {
  const cells = cellsOf(row).filter(([, found]) => isProblem(found.status));
  return item(ACCEPTED, row, [
    `<p>Reason: ${quoted(row.accepted!.reason)}</p>`,
    ...cells.map(([id, found]) => {
      const messages = row.accepted!.messages?.[id] ?? [found.message];
      const counts = pageCounts(found);
      return messages.length === 1
        ? `<p>${dot(found.status)} ${said(id, messages[0]!, counts)}</p>`
        : `<p>${dot(found.status)} <b>${SCANNERS[id].name}${counts}:</b></p>\n${list(messages.map(quoted))}`;
    }),
    ...links(row, cells),
  ]);
}

function accepted(report: Report): string[] {
  const rows = bySeverity(report.rows.filter((row) => row.accepted !== undefined));
  const unused = unusedEntries(report).map(({ title, note }) => `${text(title)} ${note}`);
  return section('accepted', `${count(rows.length, 'accepted rule')}`, [
    ...(rows.length === 0 ? [] : [
      '<p class="intro">These fail or warn on purpose, so they are not counted.</p>',
      ...rows.map(acceptedItem),
    ]),
    ...(unused.length === 0 ? [] : [`<h3>Not needed this run</h3>\n${list(unused)}`]),
  ]);
}

function disagreements(rows: Row[]): string[] {
  return section('disagreements', 'Scanners disagree', rows
    .filter((row) => row.flag === 'disagreement')
    .map((row) => [
      `<h3>${text(row.title)}</h3>`,
      list(cellsOf(row).map(([id, found]) => `${dot(found.status)} ${said(id, found.message)}`)),
    ].join('\n')));
}

function answer(row: Row, found: Cell | undefined): string {
  if (found === undefined) return '';
  const { failingPages, testedPages } = found;
  return [
    dot(found.status),
    ...(failingPages > 0 && testedPages > 1 ? [`${failingPages} of ${testedPages} pages`] : []),
    ...(marked(row, found) ? ['<span class="mark">†</span>'] : []),
  ].join(' ');
}

function rulesTable(label: string, rows: Row[]): string {
  return table(label, ['Rule', ...DEFAULT_SCANNERS.map((id) => SCANNERS[id].name)], rows.map((row) => [
    `${text(row.title)}${row.accepted === undefined ? '' : ` ${ACCEPTED}`}`,
    ...DEFAULT_SCANNERS.map((id) => answer(row, row.cells[id])),
  ]));
}

// worst first; an accepted rule comes after what is still to fix
function urgency(row: Row): number {
  return row.accepted === undefined ? RANK[row.verdict] : (RANK.pass + RANK.warn) / 2;
}

function category(name: string, rows: Row[]): string {
  const total = (verdict: Row['verdict']): number =>
    rows.filter((row) => row.accepted === undefined && row.verdict === verdict).length;
  const taken = rows.filter((row) => row.accepted !== undefined).length;
  const failed = total('fail');
  const dots = rows.map((row) => (row.accepted === undefined
    ? symbol(DOTS[row.verdict], DOT_WORDS[row.verdict], row.title)
    : symbol('☑️', 'accepted', row.title)));
  const counts = `${failed} fail, ${total('warn')} warn, ${total('pass')} pass, ${total('skip')} skipped`;
  return [
    `<details class="category"${failed > 0 ? ' open' : ''}>`,
    `<summary><span class="name">${text(name)}</span>`,
    `<span class="dots">${dots.join(' ')}</span>`,
    `<span class="counts">${counts}${taken > 0 ? `, ${taken} accepted` : ''}</span></summary>`,
    rulesTable(`Rules: ${name}`, rows.toSorted((a, b) => urgency(b) - urgency(a))),
    '</details>',
  ].join('\n');
}

function allRules(rows: Row[]): string[] {
  const names = [...new Set(rows.map((row) => row.category))];
  return section('rules', `All ${count(rows.length, 'rule')}`, rows.length === 0 ? [] : [
    `<p class="intro">One dot per rule, with its worst verdict. Open a category to see its rules. ${
      escapeHtml(legend(rows, '"n of m pages"'))}</p>`,
    ...names.map((name) => category(name, rows.filter((row) => row.category === name))),
  ]);
}

function unmapped(rows: Row[]): string[] {
  return section('unmapped', 'Unmapped checks', rows.length === 0 ? [] : [
    '<p class="intro">Checks that no rule of the catalog covers yet. They are not counted.</p>',
    rulesTable('Unmapped checks', rows),
  ]);
}

function detailCell(value: DetailCell): string {
  if (typeof value === 'string') return text(value);
  return value
    .filter(({ url }) => webUrl(url) !== null)
    .map(({ label, url }) => anchor(label, url))
    .join(' ');
}

function detailBlock(block: DetailBlock): string {
  if (block.kind === 'note') return `<p>${text(block.text)}</p>`;
  const heading = `<h4>${text(block.heading)}</h4>`;
  if (block.kind === 'table') {
    return `${heading}\n${table(block.heading, block.columns, block.rows.map((row) => row.map(detailCell)))}`;
  }
  return `${heading}\n${list(block.items.map(({ severity: level, message, resolution }) =>
    `<b>${text(level)}:</b> ${text(message)}${resolution === '' ? '' : `<p>What to do: ${text(resolution)}</p>`}`))}`;
}

function scannerDetail({ scanners }: Report, detail: Detail): string[] {
  return section('detail', 'Scanner detail', SCANNER_IDS.flatMap((id) => {
    const unanswered = scanners.find(({ scanner }) => scanner === id)?.unanswered ?? [];
    const parts = [
      ...(unanswered.length === 0 ? [] : [`<h4>URLs that did not answer</h4>\n${list(
        unanswered.map(({ url, reason }) => `${anchor(url, url)}: ${text(reason)}`),
      )}`]),
      ...(detail[id] ?? []).map(detailBlock),
    ];
    return parts.length === 0 ? [] : [`<h3>${SCANNERS[id].name}</h3>`, ...parts];
  }));
}

function fontFace(font: string): string {
  return font === '' ? '' : '@font-face{font-family:Sora;font-weight:100 800;font-display:swap;'
    + `src:url(data:font/woff2;base64,${font}) format("woff2")}\n`;
}

export function renderHtml(report: Report, { detail, catalog, font }: HtmlOptions): string {
  const { rows, tool, generatedAt } = report;
  const open = jobsOf(report, catalog.jobs);
  const time = minute(generatedAt);
  return `${[
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>Rollcall for Agent Readiness: ${text(report.target.primary)}</title>`,
    `<style>\n${fontFace(font)}${STYLE}</style>`,
    '</head>',
    '<body>',
    '<main>',
    summary(report, open),
    ...fixFirst(report, open, catalog.rules),
    ...pages(report),
    ...warnings(report, catalog.rules),
    ...accepted(report),
    ...disagreements(rows),
    ...allRules(rows),
    ...unmapped(report.unmapped),
    ...scannerDetail(report, detail),
    `<footer>${text(tool.name)} ${text(tool.version)} · ${text(time)}</footer>`,
    '</main>',
    '</body>',
    '</html>',
  ].join('\n')}\n`;
}
