// Writes the issue the monthly canary opens: what moved between the rule
// catalog and what the scanners returned in one report.json. Prints the
// markdown, or nothing when they agree. With --differences it prints, for the
// job summary, where the own scanner's verdicts differ from the others'.
//
//   node scripts/canary-report.mts <report.json> [workflow-run-url]
//   node scripts/canary-report.mts --differences <report.json>
import { readFileSync } from 'node:fs';
import { loadCatalog } from '../src/catalog.ts';
import { catalogDrift, reportDrift } from '../src/consolidate.ts';
import { cell, inline } from '../src/render/markdown.ts';
import { DEFAULT_SCANNERS, type Cell, type Report, type ScannerId, type Status } from '../src/types.ts';

// keeps one long message from taking the room of many rows
const MESSAGE_CAP = 300;

// keeps the body under GitHub's limit of 65,536 characters
const BODY_CAP = 60_000;

// An `@name` in an issue notifies that user; a zero-width space stops it.
function quiet(text: string): string {
  return text.replaceAll('@', '@\u200B');
}

function tableRow(...values: string[]): string {
  return `| ${values.map((value) => quiet(cell(value))).join(' | ')} |`;
}

function table(title: string, headings: string[], rows: string[]): string[] {
  if (rows.length === 0) return [];
  return [
    `## ${title}`, '',
    `| ${headings.join(' | ')} |`, `|${' --- |'.repeat(headings.length)}`,
    ...rows, '',
  ];
}

function shorten(message: string): string {
  return message.length > MESSAGE_CAP ? `${message.slice(0, MESSAGE_CAP)}…` : message;
}

// `skip` and `error` are no verdict
const VERDICTS: readonly Status[] = ['pass', 'warn', 'fail'];

const DIFFERENCES = {
  title: 'Where the own scanner differs',
  note: 'For information: two readings of one standard can differ, and nothing here has to be fixed.',
  headings: ['Rule', 'rollcall', 'Other scanners', 'What rollcall found'],
};

export interface Difference {
  ruleId: string; own: Cell;
  others: Array<{ scanner: ScannerId; cell: Cell }>;       // only those with another verdict
}

/** The rules where the own scanner and another gave different verdicts, in the order of the report. */
export function differences(report: Report): Difference[] {
  return report.rows.flatMap(({ ruleId, cells }) => {
    const own = cells.rollcall;
    if (own === undefined || !VERDICTS.includes(own.status)) return [];
    const others = DEFAULT_SCANNERS.flatMap((scanner) => {
      const cell = cells[scanner];
      return cell !== undefined && VERDICTS.includes(cell.status) && cell.status !== own.status
        ? [{ scanner, cell }] : [];
    });
    return others.length === 0 ? [] : [{ ruleId, own, others }];
  });
}

function differenceRows(report: Report): string[] {
  return differences(report).map(({ ruleId, own, others }) => tableRow(
    ruleId,
    own.status,
    others.map(({ scanner, cell }) => `${scanner}: ${cell.status}`).join(', '),
    shorten(own.message),
  ));
}

function differenceSection(rows: string[]): string[] {
  const [heading, blank, ...rest] = table(DIFFERENCES.title, DIFFERENCES.headings, rows);
  return heading === undefined ? [] : [heading, blank!, DIFFERENCES.note, '', ...rest];
}

// the text that `compose` gives for the most rows, of `total`, that fit
function capped(total: number, compose: (kept: number) => string): string {
  let kept = total;
  while (kept > 0 && compose(kept).length > BODY_CAP) kept -= 1;
  return compose(kept);
}

function leftOut(count: number, what: 'issue' | 'summary'): string[] {
  if (count === 0) return [];
  return [`${count} more ${count === 1 ? 'row was' : 'rows were'} left out to keep this ${what} under its size limit.`];
}

/** For the job summary. */
export function differencesSummary(report: Report): string {
  const own = report.scanners.find(({ scanner }) => scanner === 'rollcall');
  if (own?.available === false) {
    return `The own scanner was unavailable: ${quiet(inline(shorten(own.reason ?? '')))}`;
  }
  const rows = differenceRows(report);
  if (rows.length === 0) return 'The own scanner gave no verdict that differs from another scanner\'s.';
  return capped(rows.length, (kept) => [
    ...differenceSection(rows.slice(0, kept)),
    ...leftOut(rows.length - kept, 'summary'),
  ].join('\n'));
}

export function canaryIssueBody(
  drift: ReturnType<typeof catalogDrift>,
  unavailable: ScannerId[],
  { report, runUrl }: { report: Report; runUrl: string },
): string | null {
  if (drift.unmapped.length === 0 && drift.stale.length === 0) return null;
  const rows = [...report.rows, ...report.unmapped];
  const unmapped = drift.unmapped.map(({ scanner, checkId }) => {
    const found = rows
      .map(({ cells }) => cells[scanner])
      .find((entry) => entry?.checkIds.includes(checkId));
    return tableRow(scanner, checkId, found?.status ?? '', shorten(found?.message ?? ''));
  });
  const stale = drift.stale.map(
    ({ scanner, checkId, ruleId }) => tableRow(scanner, checkId, ruleId),
  );
  const differing = differenceRows(report);
  const total = unmapped.length + stale.length + differing.length;
  // the body with the first `kept` rows of the three tables, so the
  // differences are dropped before a row of drift
  const compose = (kept: number): string => [
    'The scanners and `catalog/rules.json` have moved apart. Map each unmapped check, and rename or remove each stale id.',
    '',
    `Scanned URL: ${quiet(inline(report.target.primary))}`,
    '',
    ...(unavailable.length > 0 ? [`Not checked this run: ${unavailable.join(', ')}`, ''] : []),
    ...(runUrl === '' ? [] : [`Workflow run: ${runUrl}`, '']),
    ...table('Unmapped checks', ['Scanner', 'Check id', 'Status', 'Message'], unmapped.slice(0, kept)),
    ...table(
      'Stale mappings', ['Scanner', 'Check id', 'Rule'],
      stale.slice(0, Math.max(0, kept - unmapped.length)),
    ),
    ...differenceSection(differing.slice(0, Math.max(0, kept - unmapped.length - stale.length))),
    ...leftOut(total - kept, 'issue'),
  ].join('\n');
  return capped(total, compose);
}

function readReport(path: string): Report {
  const data = JSON.parse(readFileSync(path, 'utf8')) as Partial<Report> | null;
  if (data?.schemaVersion !== 1) throw new Error(`${path} is not a schema version 1 report`);
  return data as Report;
}

function main(args: string[]): void {
  const summary = args[0] === '--differences';
  const [path, runUrl = ''] = summary ? args.slice(1) : args;
  if (path === undefined) {
    throw new Error('usage: canary-report.mts <report.json> [run-url] | --differences <report.json>');
  }
  if (summary) {
    process.stdout.write(differencesSummary(readReport(path)));
    return;
  }
  const report = readReport(path);
  const body = canaryIssueBody(
    reportDrift(loadCatalog(), report),
    report.scanners.filter((entry) => !entry.available).map((entry) => entry.scanner),
    { report, runUrl },
  );
  if (body !== null) process.stdout.write(body);
}

if (import.meta.main) main(process.argv.slice(2));
