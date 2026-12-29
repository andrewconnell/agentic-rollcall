// Writes the issue the weekly canary opens: what moved between the rule
// catalog and what the scanners returned in one report.json. Prints the
// markdown, or nothing when they agree.
//
//   node scripts/canary-report.mts <report.json> [workflow-run-url]
import { readFileSync } from 'node:fs';
import { loadCatalog } from '../src/catalog.ts';
import { catalogDrift, reportDrift } from '../src/consolidate.ts';
import { cell, inline } from '../src/render/markdown.ts';
import type { Report, ScannerId } from '../src/types.ts';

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
  const total = unmapped.length + stale.length;
  // the body with the first `kept` rows of the two tables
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
    ...(kept < total
      ? [`${total - kept} more ${total - kept === 1 ? 'row was' : 'rows were'} left out to keep this issue under its size limit.`]
      : []),
  ].join('\n');
  let kept = total;
  while (kept > 0 && compose(kept).length > BODY_CAP) kept -= 1;
  return compose(kept);
}

function readReport(path: string): Report {
  const data = JSON.parse(readFileSync(path, 'utf8')) as Partial<Report> | null;
  if (data?.schemaVersion !== 1) throw new Error(`${path} is not a schema version 1 report`);
  return data as Report;
}

function main([path, runUrl = '']: string[]): void {
  if (path === undefined) throw new Error('usage: canary-report.mts <report.json> [run-url]');
  const report = readReport(path);
  const body = canaryIssueBody(
    reportDrift(loadCatalog(), report),
    report.scanners.filter((entry) => !entry.available).map((entry) => entry.scanner),
    { report, runUrl },
  );
  if (body !== null) process.stdout.write(body);
}

if (import.meta.main) main(process.argv.slice(2));
