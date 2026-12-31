// The markdown a person reads: the scorecard, its top alone, and every
// failing page for those the scorecard cuts short. Pure functions, no I/O.
import { isProblem, minute, RANK } from '../adapters/shared.ts';
import { pageKey } from '../consolidate.ts';
import { bySeverity, jobsOf, type OpenJob, type Severity } from '../jobs.ts';
import { SCANNER_IDS } from '../types.ts';
import type {
  Catalog, Cell, Detail, Headline, Report, Row, ScannerId, Source, Status,
} from '../types.ts';
import { addonLines, addonNotes, capped, findingLists, findingsIntro, type AddonLine, type FindingList, type Writer } from './addons.ts';
import { detailMarkdown } from './detail.ts';
import { cell, codeCell, codeSpan, inline, link, shorten, webUrl } from './markdown.ts';
import {
  columnsOf, excludedRules, extentWords, failedChecks, JUDGING, judgingOf, MIXED_NOTE, notCheckedRules, OWN_NAME, OWN_PLACE, ownMode,
  seeAlso, titleOf, uncheckedWords, unusedExclusionNotes,
} from './own.ts';
import { count, sourceOf } from './words.ts';

// Exported from here on is what render/html.ts says in the same way. None
// of it is escaped, unless a comment says so.
export const DOTS: Record<Status, string> = {
  pass: '🟢', warn: '🟡', fail: '🔴', skip: '⚪', error: '⚫',
};

export const SEVERITY_WORDS: Record<Severity, string> = {
  high: '🔴 High', medium: '🟡 Medium', low: '⚪ Low',
};

const LEGEND = (counts: string): string => 'Each dot is the scanner\'s own verdict: 🟢 pass, 🟡 warn, 🔴 fail, ⚪ skip (does not apply, or no verdict), ⚫ error (the '
  + 'scanner could not run the check). An empty cell means that the scanner does not check the '
  + `rule or was unavailable. ${counts} means that n of the m pages the scanner tested `
  + 'fail; afdocs passes some checks on a threshold, so a passing rule can still have failing pages. '
  + '† means that the answers differ with the pages judged: a site-wide rule varied between '
  + 'pages, or a scanner failed only pages that no passing scanner passed.';
// in a run of the own scanner alone
const OWN_LEGEND = (counts: string): string => "Each dot is Rollcall's own verdict: 🟢 pass, 🟡 warn, 🔴 fail, ⚪ skip (does not apply, or no verdict), "
  + `⚫ error (the check could not run). ${counts} means that n of the m pages scanned fail.`;
const MIXED_LEGEND = 'An empty cell of Rollcall can also mean that its own scanner did not run the rule: '
  + 'it is excluded, outside the profiles or not checked.';
// only when a row carries the mark
const ACCEPTED_LEGEND = '☑️ accepted by the site owner (not counted).';

// GitHub drops a job summary over 1 MiB (1,048,576 bytes) for one step
export const SUMMARY_CAP_BYTES = 1_000_000;

type Scanner = Report['scanners'][number];
type Rules = Catalog['rules'];
type Named = Pick<Catalog, 'rules' | 'sources'>;

export interface ScorecardOptions {
  detail: Detail;
  failingPagesCap: number;
  catalog: Pick<Catalog, 'jobs' | 'rules' | 'sources'>;
  fullReport: string;       // where the HTML report is: one line of markdown, already safe
}
type BriefOptions = Pick<ScorecardOptions, 'catalog' | 'fullReport'>;

// A row's cells, in the order of the columns.
export function cellsOf(row: Row): Array<[ScannerId, Cell]> {
  return SCANNER_IDS.flatMap((id) => {
    const found = row.cells[id];
    return found === undefined ? [] : [[id, found]];
  });
}

export function scopeWords(report: Report, { scanner, scope, scopeCount, headline }: Scanner): string {
  if (scope === 'url-list') {
    const total = report.target.urls.length;
    const answered = scopeCount ?? total;
    const urls = `${answered < total ? `${answered} of ` : ''}${count(total, 'URL')}`;
    // the level is the first URL's alone
    return headline !== null && total > 1 ? `first URL; ${urls} scanned` : urls;
  }
  if (scope !== 'page-list') return 'site';
  // the scanner's own count first: a cell may also list files, such as llms.txt
  const pages = scopeCount ?? Math.max(
    0, ...[...report.rows, ...report.unmapped].map((row) => row.cells[scanner]?.testedPages ?? 0),
  );
  return pages === 0 ? 'pages' : count(pages, 'page');
}

function headlineWords(headline: Headline | null): string {
  if (headline === null) return 'no score';
  return headline.kind === 'level'
    ? `Level ${headline.level} — ${inline(shorten(headline.name))}`
    : `${inline(shorten(headline.grade))} · ${headline.score}`;
}

// A scanner that answered for another URL has results, but none of them
// belong to the URL the scorecard is named after.
export function firstUrlMissing(report: Report, { unanswered = [] }: Scanner): boolean {
  return unanswered.some(({ url }) => url === report.target.primary);
}

// What to say when a scanner gave a result it had already, so that nobody
// reads it as the state of the site now.
export function earlierWords({ earlierScan }: Scanner): { lead: string; rest: string } | null {
  if (earlierScan === undefined) return null;
  const { at } = earlierScan;
  return { lead: 'Not a new scan:', rest: `the result is from ${at === null ? 'an unknown time' : minute(at)}.` };
}

function scannerLine(report: Report, scanner: Scanner, sources: Source[]): string {
  const own = scanner.scanner === 'rollcall';
  const { title, link: site } = sourceOf(sources, scanner.scanner);
  if (own && scanner.available) {
    return `- ${link(OWN_NAME, site)}: ${scopeWords(report, scanner)}; ${OWN_PLACE}`;
  }
  const score = firstUrlMissing(report, scanner)
    ? 'no score; the first URL did not answer'
    : headlineWords(scanner.headline);
  const found = scanner.available
    ? `${score} (${scopeWords(report, scanner)})`
    : `unavailable: ${inline(shorten(scanner.reason!))}`;
  const earlier = earlierWords(scanner);
  return `- ${link(own ? OWN_NAME : title, site)}: ${found}${earlier === null ? '' : `. **${earlier.lead}** ${earlier.rest}`}`;
}

const WRITER: Writer = { ours: inline, theirs: codeSpan };

function addonLine({ title, link: site, words }: AddonLine): string {
  return `- ${link(title, site)}: ${words}`;
}

// A heading and its lines, or nothing when there are no lines.
function block(heading: string, lines: string[]): string[] {
  return lines.length === 0 ? [] : [heading, '', ...lines, ''];
}

// A section folded away, with how many things are in it, or nothing when
// it has no lines. GitHub renders the markdown inside only with the blank
// lines around it.
function collapsed(title: string, total: number | null, lines: string[]): string[] {
  if (lines.length === 0) return [];
  return [
    `<details><summary><b>${title}${total === null ? '' : ` (${total})`}</b></summary>`,
    '', lines.join('\n').trimEnd(), '', '</details>', '',
  ];
}

// how many of the pages a scanner tested failed, when it tested several
function pageCount({ failingPages, testedPages }: Cell): string {
  return failingPages > 0 && testedPages > 1 ? ` (${failingPages}/${testedPages} pages)` : '';
}

// How many of the pages a scanner tested fail, and how many warn, when it
// tested several. `of` stands between the count and the number tested.
export function pageCounts({ pages, failingPages, testedPages }: Cell, of = ' of '): string[] {
  if (testedPages <= 1) return [];
  const warned = pages.filter((page) => page.status === 'warn').length;
  return [
    ...(failingPages > 0 ? [`${failingPages}${of}${testedPages} pages fail`] : []),
    ...(warned > 0 ? [`${warned}${of}${testedPages} pages warn`] : []),
  ];
}

// The counts in brackets after a name, or nothing.
export function bracketed(counts: string[]): string {
  return counts.length === 0 ? '' : ` (${counts.join(', ')})`;
}

const PROBLEMS = {
  fail: { word: 'Failing', pages: pageCount },
  // the count under a warning must say which pages it means
  warn: { word: 'Warning', pages: (found: Cell) => bracketed(pageCounts(found, '/')) },
};

// text from the accept file, or from a scanner beside it
function quoted(text: string): string {
  return text.trim() === '' ? '(no message)' : cell(shorten(text));
}

function severityWords({ severity }: Row): string {
  return severity === null ? '' : ` (${severity})`;
}

// What one scanner said, after its name and page counts.
function messageLine(lead: string, { message }: Pick<Cell, 'message'>): string {
  return `  - ${lead}${message === '' ? '' : `: ${inline(shorten(message))}`}`;
}

// what the add-ons say about the rule, below what the scanners said
function noteLines(report: Report, { ruleId }: Row, sources: Source[]): string[] {
  return addonNotes(report, ruleId, sources, WRITER).map((note) => `  - ${note}`);
}

// The scanners' pages for the check, and the references of a rule that
// fails: web addresses only, once each. `href` is a safe link destination
// in markdown.
export function linksOf(
  row: Row, cells: Array<[ScannerId, Cell]>, sources: Source[],
): Array<{ label: string; href: string }> {
  const named: Array<[string, string]> = [
    ...cells.map(([id, found]): [string, string] => [sourceOf(sources, id).title, found.link ?? '']),
    ...(row.verdict === 'fail' ? row.references : []).map((url): [string, string] => ['reference', url]),
  ];
  const links = new Map<string, string>(); // destination -> label
  for (const [label, url] of named) {
    const href = webUrl(url);
    if (href !== null && !links.has(href)) links.set(href, label);
  }
  return [...links].map(([href, label]) => ({ label, href }));
}

function linkLines(row: Row, cells: Array<[ScannerId, Cell]>, sources: Source[]): string[] {
  const links = linksOf(row, cells, sources).map(({ label, href }) => link(label, href));
  return links.length === 0 ? [] : [`  - Links: ${links.join(', ')}`];
}

// Why a rule the accept list names is still a problem: one item for each
// scanner whose messages its pin does not cover.
export function brokenPins(
  { acceptList }: Report, { ruleId }: Row,
): Array<{ why: string; pinned: string[]; current: string[] }> {
  const broken = (acceptList?.unmatchedPins ?? []).filter(({ rule }) => rule === ruleId);
  return SCANNER_IDS.flatMap((id) => {
    const own = broken.filter(({ scanner }) => scanner === id);
    const [first] = own;
    if (first === undefined) return [];
    return [{
      why: first.pinned.length === 0
        ? `In the accept file, but the pin does not cover ${id}.`
        : `In the accept file, but ${id} says something that is not pinned.`,
      pinned: first.pinned,
      current: own.map(({ current }) => current),
    }];
  });
}

function pinLines(report: Report, row: Row): string[] {
  return brokenPins(report, row).flatMap(({ why, pinned, current }) => [
    `  - ${why}`,
    ...pinned.map((message) => `    - Pinned: ${quoted(message)}`),
    ...current.map((message) => `    - Now: ${quoted(message)}`),
  ]);
}

// One rule that fails or warns. Its title and description say what holds
// when the site passes, so each gets a word that says it does not yet.
function problemItem(report: Report, row: Row, verdict: 'fail' | 'warn', catalog: Named): string[] {
  const { rules, sources } = catalog;
  const { word, pages } = PROBLEMS[verdict];
  const cells = cellsOf(row).filter(([, found]) => found.status === verdict);
  const goal = rules.find((rule) => rule.id === row.ruleId)?.description;
  const judging = judgingOf(row, rules);
  const also = seeAlso(report, row, catalog);
  return [
    `- ${DOTS[verdict]} **${word}: ${inline(row.title)}**${severityWords(row)}`,
    ...(goal === undefined ? [] : [`  - Goal: ${inline(goal)}`]),
    ...(judging === null ? [] : [`  - ${JUDGING}: ${inline(judging)}`]),
    ...cells.map(([id, found]) => messageLine(`${id}${pages(found)}`, found)),
    ...noteLines(report, row, sources),
    ...(also === null ? [] : [`  - ${inline(also)}`]),
    ...pinLines(report, row),
    ...linkLines(row, cells, sources),
  ];
}

// The failing rules under their jobs, in the order of the jobs table.
function failures(report: Report, open: OpenJob[], catalog: Named): string[] {
  const lines = open.flatMap(({ title, rows }) => block(
    `#### ${inline(title)}`, rows.flatMap((row) => problemItem(report, row, 'fail', catalog)),
  ));
  return collapsed('Failing rules', open.flatMap(({ rows }) => rows).length, lines);
}

// The rules that warn and are not accepted, the most severe first.
function warnings(report: Report, catalog: Named): string[] {
  const rows = bySeverity(
    report.rows.filter((row) => row.verdict === 'warn' && row.accepted === undefined),
  );
  return collapsed(
    'Warnings', rows.length, rows.flatMap((row) => problemItem(report, row, 'warn', catalog)),
  );
}

// What each scanner that fails or warns on an accepted rule says today:
// every message, because a new cause must show also when it has no pin.
function acceptedScanners(report: Report, row: Row, sources: Source[]): string[] {
  const cells = cellsOf(row).filter(
    (found): found is [ScannerId, Cell & { status: keyof typeof PROBLEMS }] =>
      isProblem(found[1].status),
  );
  return [
    ...cells.flatMap(([id, found]) => {
      const lead = `${inline(sourceOf(sources, id).title)} ${DOTS[found.status]}${PROBLEMS[found.status].pages(found)}`;
      const messages = row.accepted?.messages?.[id] ?? [found.message];
      if (messages.length === 1) return [messageLine(lead, { message: messages[0]! })];
      return [`  - ${lead}:`, ...messages.map((message) => `    - ${quoted(message)}`)];
    }),
    ...noteLines(report, row, sources),
    ...linkLines(row, cells, sources),
  ];
}

// The entries of the accept list that accepted nothing and need not have:
// each rule's title, and what to say after it.
export function unusedEntries(
  { rows, acceptList }: Report, rules: Rules,
): Array<{ title: string; note: string }> {
  return (acceptList?.unused ?? []).map((id) => {
    const row = rows.find(({ ruleId }) => ruleId === id);
    return {
      title: row?.title ?? titleOf(rules, id),
      note: row?.verdict === 'pass'
        ? 'passes now. If it keeps passing, remove it from the accept file.'
        : 'was not judged this run, so its entry was not used.',
    };
  });
}

// The accepted rules, each with its owner's reason; `short` leaves out
// what the scanners say.
function acceptedLines(report: Report, { rules, sources }: Named, { short }: { short: boolean }): string[] {
  const entries = bySeverity(report.rows.filter((row) => row.accepted !== undefined))
    .flatMap((row) => [
      `- ☑️ **${inline(row.title)}**${severityWords(row)}`,
      `  - Reason: ${quoted(row.accepted!.reason)}`,
      ...(short ? [] : acceptedScanners(report, row, sources)),
    ]);
  return withUnused(entries, unusedEntries(report, rules).map(({ title, note }) => `${inline(title)} ${note}`));
}

// The entries of a file that the run used, then what to say of the others.
function withUnused(entries: string[], unused: string[]): string[] {
  if (unused.length === 0) return entries;
  // the blank line ends the list of entries above
  return [
    ...entries, ...(entries.length === 0 ? [] : ['']),
    'Not needed this run:', ...unused.map((note) => `- ${note}`),
  ];
}

// What the own scanner gave no verdict on although the profiles hold it.
function notRun(report: Report, rules: Rules): string[] {
  const { own } = report;
  if (own === undefined) return [];
  const excluded = excludedRules(own, rules).map(({ title, reason }) => `- **${inline(title)}**: ${quoted(reason)}`);
  const groups = notCheckedRules(own, rules).flatMap(({ why, titles }) => [
    `- ${why} (${titles.length})`, ...titles.map((title) => `  - ${inline(title)}`),
  ]);
  const unused = unusedExclusionNotes(own).map(inline);
  const failed = failedChecks(report).map(({ title, message }) => `- **${inline(title)}**: ${quoted(message)}`);
  // without an excluded rule there is no section, so the notes stand alone
  const alone = withUnused([], unused);
  return [
    ...(excluded.length > 0
      ? collapsed('Excluded', excluded.length, withUnused(excluded, unused))
      : alone.length === 0 ? [] : [...alone, '']),
    ...collapsed('Not checked', own.notChecked.length, groups),
    ...collapsed('Could not be checked', failed.length, failed),
  ];
}

// The findings of the add-ons that a rule maps, or those that none does.
function findings(lists: FindingList[], kind: 'mapped' | 'unmapped'): string[] {
  return lists.flatMap((list) => {
    const mapped = kind === 'mapped';
    const { shown, rest } = capped(list[kind]);
    const heads = [...(mapped ? ['Rule'] : []), 'Finding', 'Level', codeCell(list.countField), ...(mapped ? ['This scan'] : [])];
    const lines = shown.map(({ rule, message, level, count: total, result, said }) => [
      ...(mapped ? [cell(rule)] : []), codeCell(message), level === null ? '' : codeCell(level), total, ...(mapped ? [`${cell(result)}${said === null ? '' : `: ${codeCell(said)}`}`] : []),
    ]);
    return collapsed(`${mapped ? 'Findings' : 'Unmapped findings'} of ${inline(list.title)}`, list[kind].length, shown.length === 0 ? [] : [
      findingsIntro(list, kind, WRITER), ...(rest === null ? [] : ['', rest]), '',
      `| ${heads.join(' | ')} |`, `|${' --- |'.repeat(heads.length)}`, ...lines.map((cells) => `| ${cells.join(' | ')} |`),
    ]);
  });
}

function disagreements(all: Row[]): string[] {
  const rows = all.filter((row) => row.flag === 'disagreement');
  const lines = rows.flatMap((row) => cellsOf(row).map(([id, found], index) => {
    const title = index === 0 ? cell(row.title) : '';
    return `| ${title} | ${id} | ${DOTS[found.status]} | ${cell(shorten(found.message))} |`;
  }));
  return collapsed('Scanners disagree', rows.length, lines.length === 0
    ? []
    : ['| Rule | Scanner | Result | Message |', '| --- | --- | --- | --- |', ...lines]);
}

export function marked(row: Row, found: Cell): boolean {
  return found.mixed || (row.flag === 'scope-difference' && found.status === 'fail');
}

function statusCell(row: Row, id: ScannerId): string {
  const found = row.cells[id];
  if (found === undefined) return '';
  const unchecked = uncheckedWords(found, id);
  return `${DOTS[found.status]}${pageCount(found)}${marked(row, found) ? ' †' : ''}${unchecked === '' ? '' : ` · ${unchecked}`}`;
}

function table(report: Report, rows: Row[]): string[] {
  if (rows.length === 0) return [];
  const columns = columnsOf(report);
  const heads = ownMode(report) ? ['Result'] : columns;
  const lines = rows.map((row, index) => {
    const category = row.category === rows[index - 1]?.category ? '' : cell(row.category);
    const statuses = columns.map((id) => statusCell(row, id));
    const title = `${cell(row.title)}${row.accepted === undefined ? '' : ' ☑️'}`;
    return `| ${[category, title, ...statuses].join(' | ')} |`;
  });
  return [
    `| Category | Rule | ${heads.join(' | ')} |`,
    `| --- | --- |${' --- |'.repeat(heads.length)}`,
    ...lines,
  ];
}

interface BadPage {
  url: string; status: 'fail' | 'warn' | 'error'; scanners: ScannerId[];
  reason?: string | undefined;   // why it could not be checked
}

// The pages that fail or warn, whatever the row's verdict, each once with the worst status any
// scanner gave it, failures first. Last come those with no such status that the own scanner
// could not check.
export function badPages(row: Row): BadPage[] {
  const pages = new Map<string, BadPage>();
  for (const [id, found] of cellsOf(row)) {
    for (const { url, status, reason } of found.pages) {
      const key = pageKey(url);
      // the own scanner is the last of the cells, so the others' answers are in
      if (status === 'pass' || status === 'skip') continue;
      if (status === 'error' && (id !== 'rollcall' || pages.has(key))) continue;
      const page = pages.get(key) ?? { url, status, scanners: [], reason };
      pages.set(key, page);
      if (RANK[status] > RANK[page.status]) page.status = status;
      page.scanners.push(id);
    }
  }
  return [...pages.values()].sort((a, b) => RANK[b.status] - RANK[a.status]);
}

function pagesTitle(bad: BadPage[]): string {
  if (!bad.some(({ status }) => status === 'error')) return 'Pages to fix';
  return bad.some(({ status }) => status !== 'error')
    ? 'Pages to fix, or that could not be checked' : 'Pages that could not be checked';
}

// One heading and list for each row with such a page, `cap` pages at most.
function pageLists(report: Report, heading: string, cap: number): string[] {
  return [...report.rows, ...report.unmapped].flatMap((row) => {
    const pages = badPages(row);
    const items = pages.slice(0, cap).map(
      ({ url, status, scanners, reason }) => `- ${DOTS[status]} ${link(url, url)} (${scanners.join(', ')}${
        status === 'error' ? `, could not be checked${reason === undefined ? '' : `: ${inline(shorten(reason))}`}` : ''})`,
    );
    if (pages.length > cap) items.push(`- and ${pages.length - cap} more`);
    return block(`${heading} ${inline(row.title)}`, items);
  });
}

function unansweredList({ scanners }: Report, id: ScannerId): string[] {
  const unanswered = scanners.find(({ scanner }) => scanner === id)?.unanswered ?? [];
  return block('#### URLs that did not answer', unanswered.map(
    ({ url, reason }) => `- ${link(url, url)}: ${inline(shorten(reason))}`,
  ));
}

function details(report: Report, detail: Detail): string[] {
  return SCANNER_IDS.flatMap((id) => {
    const body = [...unansweredList(report, id), detailMarkdown(detail[id] ?? [])].join('\n').trim();
    return collapsed(`${id} detail`, null, body === '' ? [] : [body]);
  });
}

// `counts` is how the table writes a count of pages
export function legend(report: Report, counts: string): string {
  const accepted = report.rows.some((row) => row.accepted !== undefined);
  return [
    ownMode(report) ? OWN_LEGEND(counts) : LEGEND(counts),
    ...(report.own?.mixed ? [MIXED_LEGEND] : []),
    ...(accepted ? [ACCEPTED_LEGEND] : []),
  ].join(' ');
}

// What fails, where, and in how many pieces of work. Nothing fails also
// when no scanner judged anything, and that is no good news.
export function headingWords(
  { tally: { fail, applicable, accepted = 0 } }: Report, open: OpenJob[],
): { what: string; jobs: string } {
  if (fail > 0) {
    return {
      what: `${count(fail, 'rule')} ${fail === 1 ? 'fails' : 'fail'}`,
      jobs: `, in ${count(open.length, 'job')}`,
    };
  }
  return { what: `No rule ${applicable + accepted > 0 ? 'fails' : 'was judged'}`, jobs: '' };
}

function jobsTable(open: OpenJob[]): string[] {
  return open.length === 0 ? [] : [
    '| # | Job | Severity | Rules |', '| --- | --- | --- | --- |',
    ...open.map(({ title, severity, rows }, index) =>
      `| ${index + 1} | ${cell(title)} | ${SEVERITY_WORDS[severity]} | ${rows.length} |`),
  ];
}

/** The part of the scorecard above its collapsed sections. It holds no HTML. */
export function renderBrief(report: Report, { catalog, fullReport }: BriefOptions): string {
  const { pass, warn, fail, skip, accepted = 0 } = report.tally;
  const open = jobsOf(report, catalog.jobs);
  const { what, jobs } = headingWords(report, open);
  const lines = [
    `## ${what} on ${inline(report.target.primary)}${jobs}`,
    '',
    ...(report.own?.mixed ? [MIXED_NOTE, ''] : []),
    `🔴 ${fail} fail · 🟡 ${warn} warn · 🟢 ${pass} pass · ⚪ ${skip} skipped${accepted > 0 ? ` · ☑️ ${accepted} accepted` : ''}`,
    '',
    ...(report.own === undefined ? [] : extentWords(report.own).flatMap((words) => [inline(shorten(words)), ''])),
    fullReport,
    '',
    ...report.scanners.map((scanner) => scannerLine(report, scanner, catalog.sources)),
    ...addonLines(report, catalog.sources, WRITER).map(addonLine),
    '',
    ...block('### Fix first', jobsTable(open)),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

// The sections below the brief. It ends in no line break.
function belowBrief(report: Report, options: ScorecardOptions): string {
  const { rows, unmapped } = report;
  const { detail, failingPagesCap, catalog } = options;
  const bad = [...rows, ...unmapped].flatMap(badPages);
  const lists = findingLists(report, catalog);
  const pages = new Set(bad.map(({ url }) => pageKey(url)));
  return [
    ...failures(report, jobsOf(report, catalog.jobs), catalog),
    ...warnings(report, catalog),
    ...collapsed(
      'Accepted', rows.filter((row) => row.accepted !== undefined).length,
      acceptedLines(report, catalog, { short: false }),
    ),
    ...disagreements(rows),
    ...notRun(report, catalog.rules),
    ...findings(lists, 'mapped'),
    ...collapsed('All rules', rows.length, rows.length === 0 ? [] : [legend(report, '(n/m pages)'), '', ...table(report, rows)]),
    ...collapsed('Unmapped checks', unmapped.length, table(report, unmapped)),
    ...findings(lists, 'unmapped'),
    ...collapsed(pagesTitle(bad), pages.size, pageLists(report, '####', failingPagesCap)),
    ...details(report, detail),
  ].join('\n').trimEnd();
}

export function renderScorecard(report: Report, options: ScorecardOptions): string {
  return `${`${renderBrief(report, options)}\n${belowBrief(report, options)}`.trimEnd()}\n`;
}

/**
 * The scorecard for a job summary: whole when it fits, else without the
 * findings of add-ons, which push nothing else out, else its top, the
 * accepted rules in short and where the whole one is, `path`.
 */
export function renderSummary(
  report: Report, options: ScorecardOptions & { path: string },
): string {
  const scorecard = renderScorecard(report, options);
  if (Buffer.byteLength(scorecard) <= SUMMARY_CAP_BYTES) return scorecard;
  const place = `The full scorecard is in the output file ${inline(options.path)}.\n`;
  if (report.addons?.some(({ findings: found }) => found.length > 0)) {
    const { addons: _addons, ...without } = report;
    const rest = `${renderBrief(report, options)}\n${belowBrief(without, options)}\n\n`
      + `The findings of the add-ons are left out, because this scorecard is too long for a job summary with them. ${place}`;
    if (Buffer.byteLength(rest) <= SUMMARY_CAP_BYTES) return rest;
  }
  return [
    renderBrief(report, options),
    ...block('### Accepted', acceptedLines(report, options.catalog, { short: true })),
    'This scorecard is shortened, because the full one is too long for a job summary. '
      + place,
  ].join('\n');
}

export function renderFailingPages(report: Report): string {
  const lists = pageLists(report, '###', Infinity);
  const body = lists.length === 0 ? ['No failing or warning pages.'] : lists;
  const lines = [`## Pages to fix: ${inline(report.target.primary)}`, '', ...body];
  return `${lines.join('\n').trimEnd()}\n`;
}
