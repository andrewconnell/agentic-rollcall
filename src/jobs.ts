// What a report's open problems ask someone to do: the rules that fail, or
// those that warn, grouped by the job that the catalog gives each. Pure functions, no I/O.
import type { CatalogJob, CatalogRule, Report, Row } from './types.ts';

export type Severity = CatalogRule['severity'];

/** A job with at least one open rule of the verdict asked for; `rows` holds those rules only. */
export interface OpenJob { id: string; title: string; severity: Severity; rows: Row[] }

const SEVERITIES: readonly unknown[] = ['high', 'medium', 'low', null];

function rank(severity: Row['severity']): number {
  return SEVERITIES.indexOf(severity);
}

export function bySeverity(rows: Row[]): Row[] {
  return rows.toSorted((a, b) => rank(a.severity) - rank(b.severity));
}

/** The rules with the verdict that are not accepted: the most severe job first, then in the order of `jobs`. */
export function jobsOf(
  report: Report, jobs: readonly CatalogJob[], verdict: 'fail' | 'warn' = 'fail',
): OpenJob[] {
  const open = bySeverity(
    report.rows.filter((row) => row.verdict === verdict && row.accepted === undefined),
  );
  return jobs
    .flatMap(({ id, title }): OpenJob[] => {
      const rows = open.filter((row) => row.job === id);
      const [worst] = rows;
      // a catalog rule always has a severity
      return worst === undefined ? [] : [{ id, title, severity: worst.severity!, rows }];
    })
    .toSorted((a, b) => rank(a.severity) - rank(b.severity));
}
