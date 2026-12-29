// The markdown a person reads: the scorecard, and every failing page for
// those the scorecard cuts short. Pure functions, no I/O.
import { isProblem, RANK } from '../adapters/shared.ts';
import { pageKey } from '../consolidate.ts';
import { SCANNER_IDS } from '../types.ts';
import type { CatalogRule, Cell, Headline, Report, Row, ScannerId, Status } from '../types.ts';
import { cell, inline, link, shorten, webUrl } from './markdown.ts';

const SCANNERS: Record<ScannerId, { name: string; site: string }> = {
  isitagentready: { name: 'IsItAgentReady', site: 'https://isitagentready.com/' },
  isagentready: { name: 'IsAgentReady', site: 'https://isagentready.com/' },
  afdocs: { name: 'afdocs', site: 'https://afdocs.dev/' },
};

const DOTS: Record<Status, string> = {
  pass: '🟢', warn: '🟡', fail: '🔴', skip: '⚪', error: '⚫',
};

const SEVERITIES = ['high', 'medium', 'low', null];

const LEGEND = 'Each dot is the scanner\'s own verdict: 🟢 pass, 🟡 warn, 🔴 fail, ⚪ skip (does not apply, or no verdict), ⚫ error (the '
  + 'scanner could not run the check). An empty cell means that the scanner does not check the '
  + 'rule or was unavailable. (n/m pages) means that n of the m pages the scanner tested '
  + 'fail; afdocs passes some checks on a threshold, so a passing rule can still have failing pages. '
  + '† means that the answers differ with the pages judged: a site-wide rule varied between '
  + 'pages, or a scanner failed only pages that no passing scanner passed.';
// only when a row carries the mark
const ACCEPTED_LEGEND = '☑️ accepted by the site owner (not counted).';

// GitHub drops a job summary over 1 MiB (1,048,576 bytes) for one step
export const SUMMARY_CAP_BYTES = 1_000_000;

type Scanner = Report['scanners'][number];
type Rules = ReadonlyArray<Pick<CatalogRule, 'id' | 'description'>>;

// A row's cells, in the order of the columns.
function cellsOf(row: Row): Array<[ScannerId, Cell]> {
  return SCANNER_IDS.flatMap((id) => {
    const found = row.cells[id];
    return found === undefined ? [] : [[id, found]];
  });
}

function count(total: number, noun: string): string {
  return `${total} ${noun}${total === 1 ? '' : 's'}`;
}

function scopeWords(report: Report, { scanner, scope, scopeCount, headline }: Scanner): string {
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
function firstUrlMissing(report: Report, { unanswered = [] }: Scanner): boolean {
  return unanswered.some(({ url }) => url === report.target.primary);
}

function scannerLine(report: Report, scanner: Scanner): string {
  const { name, site } = SCANNERS[scanner.scanner];
  const score = firstUrlMissing(report, scanner)
    ? 'no score; the first URL did not answer'
    : headlineWords(scanner.headline);
  const found = scanner.available
    ? `${score} (${scopeWords(report, scanner)})`
    : `unavailable: ${inline(shorten(scanner.reason!))}`;
  return `- ${link(name, site)}: ${found}`;
}

// A heading and its lines, or nothing when there are no lines.
function block(heading: string, lines: string[]): string[] {
  return lines.length === 0 ? [] : [heading, '', ...lines, ''];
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

// The scanners' pages for the check, and the references of a rule that fails.
function linkLines(row: Row, cells: Array<[ScannerId, Cell]>): string[] {
  const sources: Array<[string, string]> = [
    ...cells.map(([id, found]): [string, string] => [SCANNERS[id].name, found.link ?? '']),
    ...(row.verdict === 'fail' ? row.references : []).map((url): [string, string] => ['reference', url]),
  ];
  const links = new Map<string, string>(); // destination -> link, once each
  for (const [label, url] of sources) {
    const href = webUrl(url);
    if (href !== null && !links.has(href)) links.set(href, link(label, url));
  }
  return links.size === 0 ? [] : [`  - Links: ${[...links.values()].join(', ')}`];
}

// Why a rule the accept list names is still a problem.
function pinLines({ acceptList }: Report, { ruleId }: Row): string[] {
  const broken = (acceptList?.unmatchedPins ?? []).filter(({ rule }) => rule === ruleId);
  return SCANNER_IDS.flatMap((id) => {
    const own = broken.filter(({ scanner }) => scanner === id);
    const [first] = own;
    if (first === undefined) return [];
    return [
      first.pinned.length === 0
        ? `  - In the accept file, but the pin does not cover ${id}.`
        : `  - In the accept file, but ${id} says something that is not pinned.`,
      ...first.pinned.map((message) => `    - Pinned: ${quoted(message)}`),
      ...own.map(({ current }) => `    - Now: ${quoted(current)}`),
    ];
  });
}

// One rule that fails or warns. Its title and description say what holds
// when the site passes, so each gets a word that says it does not yet.
function problemItem(report: Report, row: Row, verdict: 'fail' | 'warn', rules: Rules): string[] {
  const { word, pages } = PROBLEMS[verdict];
  const cells = cellsOf(row).filter(([, found]) => found.status === verdict);
  const goal = rules.find((rule) => rule.id === row.ruleId)?.description;
  return [
    `- ${DOTS[verdict]} **${word}: ${inline(row.title)}**${severityWords(row)}`,
    ...(goal === undefined ? [] : [`  - Goal: ${inline(goal)}`]),
    ...cells.map(([id, found]) => messageLine(`${id}${pages(found)}`, found)),
    ...pinLines(report, row),
    ...linkLines(row, cells),
  ];
}

function bySeverity(rows: Row[]): Row[] {
  return rows.toSorted((a, b) => SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity));
}

// The rules with this verdict that are not accepted, the most severe first.
function problems(report: Report, verdict: 'fail' | 'warn', rules: Rules): string[] {
  const rows = report.rows.filter((row) => row.verdict === verdict && row.accepted === undefined);
  return bySeverity(rows).flatMap((row) => problemItem(report, row, verdict, rules));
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

// The entries of the accept list that accepted nothing and need not have.
function unusedEntries({ rows, acceptList }: Report): string[] {
  return (acceptList?.unused ?? []).map((id) => {
    const row = rows.find(({ ruleId }) => ruleId === id)!;
    return row.verdict === 'pass'
      ? `- ${inline(row.title)} passes now. If it keeps passing, remove it from the accept file.`
      : `- ${inline(row.title)} was not judged this run, so its entry was not used.`;
  });
}

// The accepted rules, each with its owner's reason; `short` leaves out
// what the scanners say.
function acceptedLines(report: Report, { short }: { short: boolean }): string[] {
  const entries = bySeverity(report.rows.filter((row) => row.accepted !== undefined))
    .flatMap((row) => [
      `- ☑️ **${inline(row.title)}**${severityWords(row)}`,
      `  - Reason: ${quoted(row.accepted!.reason)}`,
      ...(short ? [] : acceptedScanners(row)),
    ]);
  const unused = unusedEntries(report);
  if (unused.length === 0) return entries;
  // the blank line ends the list of entries above
  return [...entries, ...(entries.length === 0 ? [] : ['']), 'Not needed this run:', ...unused];
}

function disagreements(rows: Row[]): string[] {
  const lines = rows
    .filter((row) => row.flag === 'disagreement')
    .flatMap((row) => cellsOf(row).map(([id, found], index) => {
      const title = index === 0 ? cell(row.title) : '';
      return `| ${title} | ${id} | ${DOTS[found.status]} | ${cell(shorten(found.message))} |`;
    }));
  return lines.length === 0
    ? []
    : ['| Rule | Scanner | Result | Message |', '| --- | --- | --- | --- |', ...lines];
}

function marked(row: Row, found: Cell): boolean {
  return found.mixed || (row.flag === 'scope-difference' && found.status === 'fail');
}

function statusCell(row: Row, found: Cell | undefined): string {
  if (found === undefined) return '';
  return `${DOTS[found.status]}${pageCount(found)}${marked(row, found) ? ' †' : ''}`;
}

function table(rows: Row[]): string[] {
  if (rows.length === 0) return [];
  const lines = rows.map((row, index) => {
    const category = row.category === rows[index - 1]?.category ? '' : cell(row.category);
    const statuses = SCANNER_IDS.map((id) => statusCell(row, row.cells[id]));
    const title = `${cell(row.title)}${row.accepted === undefined ? '' : ' ☑️'}`;
    return `| ${[category, title, ...statuses].join(' | ')} |`;
  });
  return [
    `| Category | Rule | ${SCANNER_IDS.join(' | ')} |`,
    `| --- | --- |${' --- |'.repeat(SCANNER_IDS.length)}`,
    ...lines,
  ];
}

// The pages that fail or warn, whatever the row's verdict, each once with the worst status any
// scanner gave it, failures first.
function badPages(row: Row): Array<{ url: string; status: Status; scanners: ScannerId[] }> {
  const pages = new Map<string, { url: string; status: Status; scanners: ScannerId[] }>();
  for (const [id, found] of cellsOf(row)) {
    for (const { url, status } of found.pages) {
      if (status !== 'fail' && status !== 'warn') continue;
      const key = pageKey(url);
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
      ({ url, status, scanners }) => `- ${DOTS[status]} ${link(url, url)} (${scanners.join(', ')})`,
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

// An adapter's own headings sit under the scanner's detail heading.
function details(report: Report, detail: Partial<Record<ScannerId, string>>): string[] {
  return SCANNER_IDS.flatMap((id) => {
    const own = (detail[id] ?? '').trim().replace(/^###/gm, '####');
    const body = [...unansweredList(report, id), own].join('\n').trim();
    return block(`### ${id} detail`, body === '' ? [] : [body]);
  });
}

function legend(rows: Row[]): string {
  return rows.some((row) => row.accepted !== undefined) ? `${LEGEND} ${ACCEPTED_LEGEND}` : LEGEND;
}

// The scorecard down to its warnings: what a short version keeps, before
// the accepted rules.
function topLines(report: Report, rules: Rules): string[] {
  const { pass, warn, fail, skip, accepted = 0 } = report.tally;
  const acceptedCount = accepted > 0 ? ` · ${accepted} ☑️ accepted` : '';
  return [
    `## Rollcall for Agent Readiness: ${inline(report.target.primary)}`,
    '',
    ...report.scanners.map((scanner) => scannerLine(report, scanner)),
    '',
    `${pass} 🟢 pass · ${warn} 🟡 warn · ${fail} 🔴 fail · ${skip} ⚪ skip${acceptedCount}`,
    '',
    ...block('### Fix first', problems(report, 'fail', rules)),
    ...block('### Warnings', problems(report, 'warn', rules)),
  ];
}

export function renderScorecard(
  report: Report,
  { detail, failingPagesCap, rules }: {
    detail: Partial<Record<ScannerId, string>>;
    failingPagesCap: number;
    rules: Rules;             // the catalog's, for their descriptions
  },
): string {
  const pages = pageLists(report, '####', failingPagesCap);
  const lines = [
    ...topLines(report, rules),
    ...block('### Accepted', acceptedLines(report, { short: false })),
    ...block('### Scanners disagree', disagreements(report.rows)),
    ...(report.rows.length === 0 ? [] : block('### All rules', [legend(report.rows), '', ...table(report.rows)])),
    ...block('### Unmapped checks', table(report.unmapped)),
    ...(pages.length === 0 ? [] : ['### Pages to fix', '', ...pages]),
    ...details(report, detail),
  ];
  return `${lines.join('\n').trimEnd()}\n`;
}

// The scorecard for a job summary: whole when it fits, else its top and
// where the whole one is.
export function renderSummary(
  report: Report,
  { scorecard, path, rules }: { scorecard: string; path: string; rules: Rules },
): string {
  if (Buffer.byteLength(scorecard) <= SUMMARY_CAP_BYTES) return scorecard;
  const note = '\nThis scorecard is shortened, because the full one is too long for a job summary. '
    + `The full scorecard is in the output file ${inline(path)}.\n`;
  // the accepted rules come last, and their room is set aside first
  const accepted = block('### Accepted', acceptedLines(report, { short: true }));
  const tail = accepted.length === 0 ? '' : `\n\n${accepted.join('\n').trimEnd()}`;
  let room = SUMMARY_CAP_BYTES - Buffer.byteLength(note) - Buffer.byteLength(tail);
  const kept: string[] = [];
  for (const line of topLines(report, rules)) {
    room -= Buffer.byteLength(line) + 1;
    if (room < 0) break;
    kept.push(line);
  }
  return `${kept.join('\n').trimEnd()}${tail}\n${note}`;
}

export function renderFailingPages(report: Report): string {
  const lists = pageLists(report, '###', Infinity);
  const body = lists.length === 0 ? ['No failing or warning pages.'] : lists;
  const lines = [`## Pages to fix: ${inline(report.target.primary)}`, '', ...body];
  return `${lines.join('\n').trimEnd()}\n`;
}
