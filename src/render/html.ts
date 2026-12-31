// The full report as one HTML page that needs nothing else: no script, no
// request, its styles and font inside. Pure functions, no I/O. Every text
// that comes from a scanner, a URL or a file goes through `text` or
// `escapeHtml`, and every link through `webUrl`. A prompt is such a text: it
// is only ever the content of its own element.
import { isProblem, minute, RANK } from '../adapters/shared.ts';
import { pageKey } from '../consolidate.ts';
import { bySeverity, jobsOf, type OpenJob } from '../jobs.ts';
import { SCANNER_IDS } from '../types.ts';
import type {
  Catalog, Cell, Detail, DetailBlock, DetailCell, Report, Row, ScannerId, Source, Status,
} from '../types.ts';
import { addonLines, addonNotes, capped, findingLists, findingsIntro, type AddonLine, type FindingList, type Writer } from './addons.ts';
import { FINDINGS_STYLE, STYLE } from './html-style.ts';
import { plain, shorten, webUrl } from './markdown.ts';
import {
  columnsOf, excludedRules, extentWords, failedChecks, JUDGING, judgingOf, MIXED_NOTE, notCheckedRules, OWN_NAME, OWN_PLACE, ownMode,
  seeAlso, uncheckedWords, unusedExclusionNotes,
} from './own.ts';
import type { JobPrompts } from './prompts.ts';
import {
  badPages, bracketed, brokenPins, cellsOf, DOTS, earlierWords, firstUrlMissing, headingWords, legend,
  linksOf, marked, pageCounts, scopeWords, SEVERITY_WORDS, unusedEntries,
} from './scorecard.ts';
import { count, sourceOf } from './words.ts';

export interface HtmlOptions {
  detail: Detail;
  catalog: Pick<Catalog, 'jobs' | 'rules' | 'sources'>;
  font: string;             // base64 of the woff2 file, '' for none
  prompts: JobPrompts[];
}

type Named = Pick<Catalog, 'rules' | 'sources'>;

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

function scannerCard(report: Report, scanner: Report['scanners'][number], sources: Source[]): string {
  const { title, link } = sourceOf(sources, scanner.scanner);
  const { headline } = scanner;
  const own = scanner.scanner === 'rollcall';
  const lines = [`<h2>${anchor(own ? OWN_NAME : title, link)}</h2>`];
  if (!scanner.available) {
    lines.push(`<p>Unavailable: ${text(scanner.reason!)}</p>`);
  } else if (own) {
    lines.push(`<p class="figure">${scopeWords(report, scanner)}</p>`, `<p>Where: ${OWN_PLACE}</p>`);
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

const WRITER: Writer = { ours: escapeHtml, theirs: (words) => escapeHtml(plain(words)) };

function addonCard({ title, link, words }: AddonLine): string {
  // `words` start with a word of ours or a number
  const line = `${words[0]!.toUpperCase()}${words.slice(1)}`;
  return `<article class="card">\n<h2>${anchor(title, link)}</h2>\n<p>${line}</p>\n</article>`;
}

function summary(report: Report, open: OpenJob[], sources: Source[]): string {
  const { tally, target, own } = report;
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
    ...(own?.mixed ? [`<p class="intro">${text(MIXED_NOTE)}</p>`] : []),
    ...(own === undefined ? [] : extentWords(own).map((words) => `<p class="intro">${text(words)}</p>`)),
    '<div class="card tally">',
    // the list below says the same
    ...(parts.length === 0 ? [] : [`<div class="bar" aria-hidden="true">${parts.join('')}</div>`]),
    list(legends),
    '</div>',
    `<div class="cards">\n${[
      ...report.scanners.map((scanner) => scannerCard(report, scanner, sources)),
      ...addonLines(report, sources, WRITER).map(addonCard),
    ].join('\n')}\n</div>`,
    '</section>',
  ].join('\n');
}

function severity({ severity: found }: Row): string {
  return found === null ? '' : ` <small>(${found})</small>`;
}

function links(row: Row, cells: Array<[ScannerId, Cell]>, sources: Source[]): string[] {
  const found = linksOf(row, cells, sources).map(({ label, href }) => anchor(label, href));
  return found.length === 0 ? [] : [`<p class="links">Links: ${found.join(' ')}</p>`];
}

// a scanner's name and what it said; `counts` is ours
function said({ title }: Source, message: string, counts = ''): string {
  const lead = `${text(title)}${counts}`;
  return message.trim() === '' ? `<b>${lead}</b>` : `<b>${lead}:</b> ${text(message)}`;
}

// what the add-ons say about the rule, below what the scanners said
function notes(report: Report, { ruleId }: Row, sources: Source[]): string[] {
  return addonNotes(report, ruleId, sources, WRITER).map((note) => `<p>${note}</p>`);
}

// A prompt, closed. Not `text`, which would cut it: its own limits are in
// prompts.ts. `subject` tells blocks with the same label apart for a screen
// reader; the name starts with the label, as a person who speaks it expects.
function promptBlock(label: string, prompt: string, subject: string): string {
  return `<details class="prompt"><summary aria-label="${label}: ${text(subject)}">${label}</summary><pre>${escapeHtml(prompt)}</pre></details>`;
}

/** The prompt of each rule, by rule id. */
type RuleTexts = ReadonlyMap<string, string>;

function jobBlock(job: JobPrompts | undefined): string[] {
  if (job === undefined || job.text === null) return [];
  // Fix first counts failing rules only, so say what else the prompt covers
  const warned = job.rules.some(({ verdict }) => verdict === 'warn') ? ', warnings included' : '';
  return [promptBlock(`Prompt to fix the whole job (${count(job.rules.length, 'rule')}${warned})`, job.text, job.title)];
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
function problem(
  report: Report, row: Row, verdict: 'fail' | 'warn', catalog: Named, texts: RuleTexts,
): string {
  const { rules, sources } = catalog;
  const prompt = texts.get(row.ruleId);
  const cells = cellsOf(row).filter(([, found]) => found.status === verdict);
  const goal = rules.find(({ id }) => id === row.ruleId)?.description;
  const judging = judgingOf(row, rules);
  const also = seeAlso(report, row, catalog);
  return item(dot(verdict), row, [
    ...(goal === undefined ? [] : [`<p class="goal">${text(goal)}</p>`]),
    ...(judging === null ? [] : [`<p class="goal">${JUDGING}: ${text(judging)}</p>`]),
    ...cells.map(([id, found]) => `<p>${said(sourceOf(sources, id), found.message, bracketed(pageCounts(found)))}</p>`),
    ...notes(report, row, sources),
    ...brokenPins(report, row).map(({ why, pinned, current }) => `<p>${text(why)}</p>\n${list([
      ...pinned.map((message) => `Pinned: ${quoted(message)}`),
      ...current.map((message) => `Now: ${quoted(message)}`),
    ])}`),
    ...(also === null ? [] : [`<p>${text(also)}</p>`]),
    ...links(row, cells, sources),
    ...(prompt === undefined ? [] : [promptBlock('Prompt to fix this rule', prompt, row.title)]),
  ]);
}

function fixFirst(
  report: Report, open: OpenJob[], catalog: Named, prompts: JobPrompts[], texts: RuleTexts,
): string[] {
  const jobs = open.map(({ id, title, severity: worst, rows }, index) => [
    `<details class="job"${index === 0 ? ' open' : ''}>`,
    `<summary><span class="number">${index + 1}</span> <span class="name">${text(title)}</span>`,
    `<span class="tag ${worst}">${SEVERITY_WORDS[worst]}</span> <span class="tag">${count(rows.length, 'rule')}</span></summary>`,
    ...jobBlock(prompts.find((job) => job.id === id)),
    ...rows.map((row) => problem(report, row, 'fail', catalog, texts)),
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

interface PageRow { row: Row; reason?: string | undefined }

// Each bad page once, with every rule that is not green on it.
function pages(report: Report): string[] {
  const found = new Map<string, { url: string } & Record<'fail' | 'warn' | 'error', PageRow[]>>();
  for (const row of [...report.rows, ...report.unmapped]) {
    for (const { url, status, reason } of badPages(row)) {
      const page = found.get(pageKey(url)) ?? { url, fail: [], warn: [], error: [] };
      found.set(pageKey(url), page);
      page[status].push({ row, reason });
    }
  }
  const names = (rows: PageRow[]): string => list(rows.map(
    ({ row }) => `${text(row.title)}${row.accepted === undefined ? '' : ` ${ACCEPTED}`}`,
  ));
  // one reason, such as a 404, often holds for every rule
  const byReason = (rows: PageRow[]): string => [...new Set(rows.map(({ reason }) => reason))]
    .map((why) => `${why === undefined ? '' : text(why)}${names(rows.filter(({ reason }) => reason === why))}`)
    .join('\n');
  const all = [...found.values()];
  const unchecked = all.some(({ error }) => error.length > 0);
  const toFix = all.filter(({ fail, warn }) => fail.length + warn.length > 0).length;
  const others = all.length - toFix;   // those that could only not be checked
  const rows = all
    .sort((a, b) => b.fail.length - a.fail.length || b.warn.length - a.warn.length)
    .map(({ url, fail, warn, error }) => [
      anchor(pageLabel(report, url), url), names(fail), names(warn), ...(unchecked ? [byReason(error)] : []),
    ]);
  const title = toFix === 0
    ? `${count(others, 'page')} could not be checked`
    : `${count(toFix, 'page')} to fix${others === 0 ? '' : `, ${others} could not be checked`}`;
  return section('pages', title, rows.length === 0 ? [] : [
    `<p class="intro">Every page that a scanner failed or warned about${unchecked ? ', or could not check' : ''}, once each.</p>`,
    table('Pages to fix', ['Page', 'Fails', 'Warns', ...(unchecked ? ['Could not be checked'] : [])], rows),
  ]);
}

function warnings(report: Report, catalog: Named, texts: RuleTexts): string[] {
  const rows = bySeverity(
    report.rows.filter((row) => row.verdict === 'warn' && row.accepted === undefined),
  );
  return section('warnings', count(rows.length, 'warning'), rows.length === 0 ? [] : [
    `<div class="columns">\n${rows.map((row) => problem(report, row, 'warn', catalog, texts)).join('\n')}\n</div>`,
  ]);
}

// Every message, because a new cause must show also when it has no pin.
function acceptedItem(report: Report, row: Row, sources: Source[]): string {
  const cells = cellsOf(row).filter(([, found]) => isProblem(found.status));
  return item(ACCEPTED, row, [
    `<p>Reason: ${quoted(row.accepted!.reason)}</p>`,
    ...cells.map(([id, found]) => {
      const messages = row.accepted!.messages?.[id] ?? [found.message];
      const counts = bracketed(pageCounts(found));
      return messages.length === 1
        ? `<p>${dot(found.status)} ${said(sourceOf(sources, id), messages[0]!, counts)}</p>`
        : `<p>${dot(found.status)} <b>${text(sourceOf(sources, id).title)}${counts}:</b></p>\n${list(messages.map(quoted))}`;
    }),
    ...notes(report, row, sources),
    ...links(row, cells, sources),
  ]);
}

function accepted(report: Report, { rules, sources }: Named): string[] {
  const rows = bySeverity(report.rows.filter((row) => row.accepted !== undefined));
  const unused = unusedEntries(report, rules).map(({ title, note }) => `${text(title)} ${note}`);
  return section('accepted', `${count(rows.length, 'accepted rule')}`, [
    ...(rows.length === 0 ? [] : [
      '<p class="intro">These fail or warn on purpose, so they are not counted.</p>',
      ...rows.map((row) => acceptedItem(report, row, sources)),
    ]),
    ...(unused.length === 0 ? [] : [`<h3>Not needed this run</h3>\n${list(unused)}`]),
  ]);
}

function disagreements(rows: Row[], sources: Source[]): string[] {
  return section('disagreements', 'Scanners disagree', rows
    .filter((row) => row.flag === 'disagreement')
    .map((row) => [
      `<h3>${text(row.title)}</h3>`,
      list(cellsOf(row).map(([id, found]) => `${dot(found.status)} ${said(sourceOf(sources, id), found.message)}`)),
    ].join('\n')));
}

function answer(row: Row, id: ScannerId): string {
  const found = row.cells[id];
  if (found === undefined) return '';
  const { failingPages, testedPages } = found;
  const unchecked = uncheckedWords(found, id);
  return [
    dot(found.status),
    ...(failingPages > 0 && testedPages > 1 ? [`${failingPages} of ${testedPages} pages`] : []),
    ...(marked(row, found) ? ['<span class="mark">†</span>'] : []),
    ...(unchecked === '' ? [] : [`· ${unchecked}`]),
  ].join(' ');
}

function rulesTable(report: Report, label: string, rows: Row[], sources: Source[]): string {
  const columns = columnsOf(report);
  const heads = ownMode(report) ? ['Result'] : columns.map((id) => sourceOf(sources, id).title);
  return table(label, ['Rule', ...heads], rows.map((row) => [
    `${text(row.title)}${row.accepted === undefined ? '' : ` ${ACCEPTED}`}`,
    ...columns.map((id) => answer(row, id)),
  ]));
}

// worst first; an accepted rule comes after what is still to fix
function urgency(row: Row): number {
  return row.accepted === undefined ? RANK[row.verdict] : (RANK.pass + RANK.warn) / 2;
}

function category(report: Report, name: string, rows: Row[], sources: Source[]): string {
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
    rulesTable(report, `Rules: ${name}`, rows.toSorted((a, b) => urgency(b) - urgency(a)), sources),
    '</details>',
  ].join('\n');
}

function allRules(report: Report, sources: Source[]): string[] {
  const { rows } = report;
  const names = [...new Set(rows.map((row) => row.category))];
  return section('rules', `All ${count(rows.length, 'rule')}`, rows.length === 0 ? [] : [
    `<p class="intro">One dot per rule, with its worst verdict. Open a category to see its rules. ${
      escapeHtml(legend(report, '"n of m pages"'))}</p>`,
    ...names.map((name) => category(report, name, rows.filter((row) => row.category === name), sources)),
  ]);
}

function unmapped(report: Report, sources: Source[]): string[] {
  const { unmapped: rows } = report;
  return section('unmapped', 'Unmapped checks', rows.length === 0 ? [] : [
    '<p class="intro">Checks that no rule of the catalog covers yet. They are not counted.</p>',
    rulesTable(report, 'Unmapped checks', rows, sources),
  ]);
}

// a table folded away, with how many things are in it
function folded(
  name: string, about: string, total: number, columns: string[], rows: string[][], noun = 'rule',
): string[] {
  return rows.length === 0 ? [] : [[
    '<details class="category">',
    `<summary><span class="name">${name}</span>`,
    `<span class="dots">${about}</span>`,
    `<span class="counts">${count(total, noun)}</span></summary>`,
    table(name, columns, rows),
    '</details>',
  ].join('\n')];
}

// What the own scanner gave no verdict on although the profiles hold it.
function notRun(report: Report, rules: Catalog['rules']): string[] {
  const { own } = report;
  if (own === undefined) return [];
  const unused = unusedExclusionNotes(own).map(text);
  const failed = failedChecks(report).map(({ title, message }) => [text(title), quoted(message)]);
  return section('not-run', `Not judged${own.mixed ? " by Rollcall's own scanner" : ''}`, [
    ...folded(
      'Excluded', 'Left out by the config file', own.excluded.length, ['Rule', 'Reason'],
      excludedRules(own, rules).map(({ title, reason }) => [text(title), quoted(reason)]),
    ),
    ...folded(
      'Not checked', 'No check could run for these', own.notChecked.length, ['Why', 'Rules'],
      notCheckedRules(own, rules).map(({ why, titles }) => [why, list(titles.map(text))]),
    ),
    ...folded('Could not be checked', 'The check ended in an error', failed.length, ['Rule', 'Why'], failed),
    ...(unused.length === 0 ? [] : [`<h3>Not needed this run</h3>\n${list(unused)}`]),
  ]);
}

// The findings of the add-ons that a rule maps, or those that none does.
function findings(lists: FindingList[], kind: 'mapped' | 'unmapped'): string[] {
  return lists.flatMap((list) => {
    const mapped = kind === 'mapped';
    const { shown, rest } = capped(list[kind]);
    if (shown.length === 0) return [];
    const columns = [...(mapped ? ['Rule'] : []), 'Finding', 'Level', list.countField, ...(mapped ? ['This scan'] : [])];
    const rows = shown.map(({ rule, message, level, count: total, result, said: quote }) => [
      ...(mapped ? [text(rule)] : []), WRITER.theirs(message), level === null ? '' : WRITER.theirs(level), total,
      ...(mapped ? [`${text(result)}${quote === null ? '' : `: ${text(quote)}`}`] : []),
    ]);
    return section(
      `addon-${list.id}${mapped ? '' : '-unmapped'}`,
      `${mapped ? 'Findings' : 'Unmapped findings'} of ${text(list.title)}`,
      [
        `<p class="intro">${findingsIntro(list, kind, WRITER)}${rest === null ? '' : ` ${rest}`}</p>`,
        ...folded(
          mapped ? 'Findings by rule' : 'Findings without a rule', mapped ? 'Beside what this scan says of the rule' : 'Not in the catalog yet', list[kind].length, columns, rows, 'finding',
        ),
      ],
    );
  });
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

function scannerDetail({ scanners }: Report, detail: Detail, sources: Source[]): string[] {
  return section('detail', 'Scanner detail', SCANNER_IDS.flatMap((id) => {
    const unanswered = scanners.find(({ scanner }) => scanner === id)?.unanswered ?? [];
    const parts = [
      ...(unanswered.length === 0 ? [] : [`<h4>URLs that did not answer</h4>\n${list(
        unanswered.map(({ url, reason }) => `${anchor(url, url)}: ${text(reason)}`),
      )}`]),
      ...(detail[id] ?? []).map(detailBlock),
    ];
    return parts.length === 0 ? [] : [`<h3>${text(sourceOf(sources, id).title)}</h3>`, ...parts];
  }));
}

function fontFace(font: string): string {
  return font === '' ? '' : '@font-face{font-family:Sora;font-weight:100 800;font-display:swap;'
    + `src:url(data:font/woff2;base64,${font}) format("woff2")}\n`;
}

export function renderHtml(report: Report, { detail, catalog, font, prompts }: HtmlOptions): string {
  const { rows, tool, generatedAt } = report;
  const { sources } = catalog;
  const open = jobsOf(report, catalog.jobs);
  const time = minute(generatedAt);
  const lists = findingLists(report, catalog);
  const texts = new Map(prompts.flatMap((job) => job.rules.map(({ ruleId, text: prompt }) => [ruleId, prompt])));
  return `${[
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>Rollcall for Agent Readiness: ${text(report.target.primary)}</title>`,
    `<style>\n${fontFace(font)}${STYLE}${lists.length === 0 ? '' : FINDINGS_STYLE}</style>`,
    '</head>',
    '<body>',
    '<main>',
    summary(report, open, sources),
    ...fixFirst(report, open, catalog, prompts, texts),
    ...pages(report),
    ...warnings(report, catalog, texts),
    ...accepted(report, catalog),
    ...disagreements(rows, sources),
    ...notRun(report, catalog.rules),
    ...findings(lists, 'mapped'),
    ...allRules(report, sources),
    ...unmapped(report, sources),
    ...findings(lists, 'unmapped'),
    ...scannerDetail(report, detail, sources),
    `<footer>${text(tool.name)} ${text(tool.version)} · ${text(time)}</footer>`,
    '</main>',
    '</body>',
    '</html>',
  ].join('\n')}\n`;
}
