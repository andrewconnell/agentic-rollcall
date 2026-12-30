// The markdown a person reads: the scorecard, its top alone, and every
// failing page for those the scorecard cuts short. Pure functions, no I/O.
import { isProblem, minute, RANK } from '../adapters/shared.ts';
import { pageKey } from '../consolidate.ts';
import { bySeverity, jobsOf, type OpenJob, type Severity } from '../jobs.ts';
import { DEFAULT_SCANNERS, SCANNER_IDS } from '../types.ts';
import type { NotCheckedReason } from '../own/select.ts';
import type {
  Catalog, Cell, Detail, Headline, OwnReport, Report, Row, ScannerId, Status,
} from '../types.ts';
import { detailMarkdown } from './detail.ts';
import { cell, inline, link, shorten, webUrl } from './markdown.ts';

// Exported from here on is what render/html.ts says in the same way. None
// of it is escaped, unless a comment says so.
export const SCANNERS: Record<ScannerId, { name: string; site: string }> = {
  isitagentready: { name: 'IsItAgentReady', site: 'https://isitagentready.com/' },
  isagentready: { name: 'IsAgentReady', site: 'https://isagentready.com/' },
  afdocs: { name: 'afdocs', site: 'https://afdocs.dev/' },
  rollcall: { name: 'Rollcall', site: 'https://github.com/andrewconnell/agentic-rollcall' },
};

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

// The own scanner in the words of both renderers and of the run log.
export const MIXED_NOTE = "This run mixes Rollcall's own scanner with other scanners. "
  + 'The own scanner is meant to be run in their place, not beside them.';
export const OWN_NAME = "Rollcall's own checks";
export const OWN_PLACE = 'local, no URL is sent to a scanning service';

const NOT_CHECKED_WORDS: Record<NotCheckedReason, string> = {
  public: 'needs the public site',
  browser: 'needs a browser',
  hosted: 'needs a hosted service',
  'no-check': 'not checked yet',
};
const NOT_CHECKED_REASONS = Object.keys(NOT_CHECKED_WORDS) as NotCheckedReason[];

// GitHub drops a job summary over 1 MiB (1,048,576 bytes) for one step
export const SUMMARY_CAP_BYTES = 1_000_000;

type Scanner = Report['scanners'][number];
type Rules = Catalog['rules'];

export interface ScorecardOptions {
  detail: Detail;
  failingPagesCap: number;
  catalog: Pick<Catalog, 'jobs' | 'rules'>;
  fullReport: string;       // where the HTML report is: one line of markdown, already safe
}
type BriefOptions = Pick<ScorecardOptions, 'catalog' | 'fullReport'>;

// The columns of a table of rules: in a run of the own scanner alone, its
// verdict is the only one.
export function columnsOf({ own }: Report): readonly ScannerId[] {
  if (own === undefined) return DEFAULT_SCANNERS;
  return own.mixed ? SCANNER_IDS : ['rollcall'];
}

// whether the own scanner ran alone
export function ownMode({ own }: Report): boolean {
  return own !== undefined && !own.mixed;
}

// a rule that the run may have no row for
function titleOf(rules: Rules, id: string): string {
  return rules.find((rule) => rule.id === id)!.title;
}

export function profileWords({ profiles, leftOut, mixed }: OwnReport): string {
  const names = `Profiles: ${profiles === 'all' ? 'all' : profiles.join(', ')}`;
  if (leftOut === 0) return names;
  const [are, were] = leftOut === 1 ? ['is', 'was'] : ['are', 'were'];
  return `${names}. ${count(leftOut, 'rule')} ${are} outside these profiles and ${were} not run${
    mixed ? " by Rollcall's own scanner" : ''}.`;
}

export function excludedRules({ excluded }: OwnReport, rules: Rules): Array<{ title: string; reason: string }> {
  return excluded.map(({ rule, reason }) => ({ title: titleOf(rules, rule), reason }));
}

export function unusedExclusionNotes({ unusedExclusions }: OwnReport): string[] {
  return unusedExclusions.map((rule) => `'${rule}' is excluded, but the profiles already leave it out`);
}

// the titles of the rules without a check in this run, by reason
export function notCheckedRules({ notChecked }: OwnReport, rules: Rules): Array<{ why: string; titles: string[] }> {
  return NOT_CHECKED_REASONS.flatMap((reason) => {
    const titles = notChecked.filter(({ why }) => why === reason).map(({ rule }) => titleOf(rules, rule));
    return titles.length === 0 ? [] : [{ why: NOT_CHECKED_WORDS[reason], titles }];
  });
}

// In a run of the own scanner alone, which checks of the others match the
// rule, or null when none does.
export function seeAlso(report: Report, { ruleId }: Row, rules: Rules): string | null {
  if (!ownMode(report)) return null;
  const { checks } = rules.find(({ id }) => id === ruleId)!;
  const named = DEFAULT_SCANNERS.flatMap((id) => {
    const ids = checks[id] ?? [];
    return ids.length === 0 ? [] : [`${SCANNERS[id].name} (${ids.join(', ')})`];
  });
  return named.length === 0 ? null : `See also: ${named.join(', ')}`;
}

// An error on one page is below the pass of another, so a cell of the own
// scanner says it beside its dot; '' when every page was checked.
export function uncheckedWords({ pages }: Cell, id: ScannerId): string {
  const unchecked = id === 'rollcall' ? pages.filter(({ status }) => status === 'error').length : 0;
  return unchecked === 0 ? '' : `${count(unchecked, 'page')} could not be checked`;
}

// A row's cells, in the order of the columns.
export function cellsOf(row: Row): Array<[ScannerId, Cell]> {
  return SCANNER_IDS.flatMap((id) => {
    const found = row.cells[id];
    return found === undefined ? [] : [[id, found]];
  });
}

export function count(total: number, noun: string): string {
  return `${total} ${noun}${total === 1 ? '' : 's'}`;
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

function scannerLine(report: Report, scanner: Scanner): string {
  const own = scanner.scanner === 'rollcall';
  const { name, site } = SCANNERS[scanner.scanner];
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
  return `- ${link(own ? OWN_NAME : name, site)}: ${found}${earlier === null ? '' : `. **${earlier.lead}** ${earlier.rest}`}`;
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

// The same under a warning, where the count must say which pages it means.
function warnCount({ pages, failingPages, testedPages }: Cell): string {
  if (testedPages <= 1) return '';
  const warned = pages.filter((page) => page.status === 'warn').length;
  const counts = [
    ...(failingPages > 0 ? [`${failingPages}/${testedPages} pages fail`] : []),
    ...(warned > 0 ? [`${warned}/${testedPages} pages warn`] : []),
  ];
  return counts.length === 0 ? '' : ` (${counts.join(', ')})`;
}

const PROBLEMS = {
  fail: { word: 'Failing', pages: pageCount },
  warn: { word: 'Warning', pages: warnCount },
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

// The scanners' pages for the check, and the references of a rule that
// fails: web addresses only, once each. `href` is a safe link destination
// in markdown.
export function linksOf(
  row: Row, cells: Array<[ScannerId, Cell]>,
): Array<{ label: string; href: string }> {
  const sources: Array<[string, string]> = [
    ...cells.map(([id, found]): [string, string] => [SCANNERS[id].name, found.link ?? '']),
    ...(row.verdict === 'fail' ? row.references : []).map((url): [string, string] => ['reference', url]),
  ];
  const links = new Map<string, string>(); // destination -> label
  for (const [label, url] of sources) {
    const href = webUrl(url);
    if (href !== null && !links.has(href)) links.set(href, label);
  }
  return [...links].map(([href, label]) => ({ label, href }));
}

function linkLines(row: Row, cells: Array<[ScannerId, Cell]>): string[] {
  const links = linksOf(row, cells).map(({ label, href }) => link(label, href));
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
function problemItem(report: Report, row: Row, verdict: 'fail' | 'warn', rules: Rules): string[] {
  const { word, pages } = PROBLEMS[verdict];
  const cells = cellsOf(row).filter(([, found]) => found.status === verdict);
  const goal = rules.find((rule) => rule.id === row.ruleId)?.description;
  const also = seeAlso(report, row, rules);
  return [
    `- ${DOTS[verdict]} **${word}: ${inline(row.title)}**${severityWords(row)}`,
    ...(goal === undefined ? [] : [`  - Goal: ${inline(goal)}`]),
    ...cells.map(([id, found]) => messageLine(`${id}${pages(found)}`, found)),
    ...(also === null ? [] : [`  - ${inline(also)}`]),
    ...pinLines(report, row),
    ...linkLines(row, cells),
  ];
}

// The failing rules under their jobs, in the order of the jobs table.
function failures(report: Report, open: OpenJob[], rules: Rules): string[] {
  const lines = open.flatMap(({ title, rows }) => block(
    `#### ${inline(title)}`, rows.flatMap((row) => problemItem(report, row, 'fail', rules)),
  ));
  return collapsed('Failing rules', open.flatMap(({ rows }) => rows).length, lines);
}

// The rules that warn and are not accepted, the most severe first.
function warnings(report: Report, rules: Rules): string[] {
  const rows = bySeverity(
    report.rows.filter((row) => row.verdict === 'warn' && row.accepted === undefined),
  );
  return collapsed(
    'Warnings', rows.length, rows.flatMap((row) => problemItem(report, row, 'warn', rules)),
  );
}

// What each scanner that fails or warns on an accepted rule says today:
// every message, because a new cause must show also when it has no pin.
function acceptedScanners(row: Row): string[] {
  const cells = cellsOf(row).filter(
    (found): found is [ScannerId, Cell & { status: keyof typeof PROBLEMS }] =>
      isProblem(found[1].status),
  );
  return [
    ...cells.flatMap(([id, found]) => {
      const lead = `${SCANNERS[id].name} ${DOTS[found.status]}${PROBLEMS[found.status].pages(found)}`;
      const messages = row.accepted?.messages?.[id] ?? [found.message];
      if (messages.length === 1) return [messageLine(lead, { message: messages[0]! })];
      return [`  - ${lead}:`, ...messages.map((message) => `    - ${quoted(message)}`)];
    }),
    ...linkLines(row, cells),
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
function acceptedLines(report: Report, rules: Rules, { short }: { short: boolean }): string[] {
  const entries = bySeverity(report.rows.filter((row) => row.accepted !== undefined))
    .flatMap((row) => [
      `- ☑️ **${inline(row.title)}**${severityWords(row)}`,
      `  - Reason: ${quoted(row.accepted!.reason)}`,
      ...(short ? [] : acceptedScanners(row)),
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

// What the own scanner did not run although the profiles hold it.
function notRun({ own }: Report, rules: Rules): string[] {
  if (own === undefined) return [];
  const excluded = excludedRules(own, rules).map(({ title, reason }) => `- **${inline(title)}**: ${quoted(reason)}`);
  const groups = notCheckedRules(own, rules).flatMap(({ why, titles }) => [
    `- ${why} (${titles.length})`, ...titles.map((title) => `  - ${inline(title)}`),
  ]);
  return [
    ...collapsed('Excluded', own.excluded.length, withUnused(excluded, unusedExclusionNotes(own).map(inline))),
    ...collapsed('Not checked', own.notChecked.length, groups),
  ];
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

interface BadPage { url: string; status: 'fail' | 'warn' | 'error'; scanners: ScannerId[] }

// The pages that fail or warn, whatever the row's verdict, each once with the worst status any
// scanner gave it, failures first. Last come those with no such status that the own scanner
// could not check.
export function badPages(row: Row): BadPage[] {
  const pages = new Map<string, BadPage>();
  for (const [id, found] of cellsOf(row)) {
    for (const { url, status } of found.pages) {
      const key = pageKey(url);
      // the own scanner is the last of the cells, so the others' answers are in
      if (status === 'pass' || status === 'skip') continue;
      if (status === 'error' && (id !== 'rollcall' || pages.has(key))) continue;
      const page = pages.get(key) ?? { url, status, scanners: [] };
      pages.set(key, page);
      if (RANK[status] > RANK[page.status]) page.status = status;
      page.scanners.push(id);
    }
  }
  return [...pages.values()].sort((a, b) => RANK[b.status] - RANK[a.status]);
}

// One heading and list for each row with such a page, `cap` pages at most.
function pageLists(report: Report, heading: string, cap: number): string[] {
  return [...report.rows, ...report.unmapped].flatMap((row) => {
    const pages = badPages(row);
    const items = pages.slice(0, cap).map(
      ({ url, status, scanners }) => `- ${DOTS[status]} ${link(url, url)} (${scanners.join(', ')}${
        status === 'error' ? ', could not be checked' : ''})`,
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
    ...(report.own === undefined ? [] : [profileWords(report.own), '']),
    fullReport,
    '',
    ...report.scanners.map((scanner) => scannerLine(report, scanner)),
    '',
    ...block('### Fix first', jobsTable(open)),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

export function renderScorecard(report: Report, options: ScorecardOptions): string {
  const { rows, unmapped } = report;
  const { detail, failingPagesCap, catalog } = options;
  const bad = [...rows, ...unmapped].flatMap(badPages);
  const pages = new Set(bad.map(({ url }) => pageKey(url)));
  const pagesTitle = bad.some(({ status }) => status === 'error')
    ? 'Pages to fix, or that could not be checked' : 'Pages to fix';
  const lines = [
    renderBrief(report, options),
    ...failures(report, jobsOf(report, catalog.jobs), catalog.rules),
    ...warnings(report, catalog.rules),
    ...collapsed(
      'Accepted', rows.filter((row) => row.accepted !== undefined).length,
      acceptedLines(report, catalog.rules, { short: false }),
    ),
    ...disagreements(rows),
    ...notRun(report, catalog.rules),
    ...collapsed('All rules', rows.length, rows.length === 0 ? [] : [legend(report, '(n/m pages)'), '', ...table(report, rows)]),
    ...collapsed('Unmapped checks', unmapped.length, table(report, unmapped)),
    ...collapsed(pagesTitle, pages.size, pageLists(report, '####', failingPagesCap)),
    ...details(report, detail),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * The scorecard for a job summary: whole when it fits, else its top, the
 * accepted rules in short and where the whole one is, `path`.
 */
export function renderSummary(
  report: Report, options: ScorecardOptions & { path: string },
): string {
  const scorecard = renderScorecard(report, options);
  if (Buffer.byteLength(scorecard) <= SUMMARY_CAP_BYTES) return scorecard;
  return [
    renderBrief(report, options),
    ...block('### Accepted', acceptedLines(report, options.catalog.rules, { short: true })),
    'This scorecard is shortened, because the full one is too long for a job summary. '
      + `The full scorecard is in the output file ${inline(options.path)}.\n`,
  ].join('\n');
}

export function renderFailingPages(report: Report): string {
  const lists = pageLists(report, '###', Infinity);
  const body = lists.length === 0 ? ['No failing or warning pages.'] : lists;
  const lines = [`## Pages to fix: ${inline(report.target.primary)}`, '', ...body];
  return `${lines.join('\n').trimEnd()}\n`;
}
