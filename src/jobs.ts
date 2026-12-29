// What a report's open failures ask someone to do: the failing rules,
// grouped by the job that the catalog gives each. Pure functions, no I/O.
import type { CatalogJob, CatalogRule, Report, Row } from './types.ts';

export type Severity = CatalogRule['severity'];

/** A job with at least one rule that fails and is not accepted; `rows` holds those rules only. */
export interface OpenJob { id: string; title: string; severity: Severity; rows: Row[] }

const SEVERITIES: readonly unknown[] = ['high', 'medium', 'low', null];

function rank(severity: Row['severity']): number {
  return SEVERITIES.indexOf(severity);
}

export function bySeverity(rows: Row[]): Row[] {
  return rows.toSorted((a, b) => rank(a.severity) - rank(b.severity));
}

/** The most severe job first, then in the order of `jobs`. */
export function jobsOf(report: Report, jobs: readonly CatalogJob[]): OpenJob[] {
  const failing = bySeverity(
    report.rows.filter((row) => row.verdict === 'fail' && row.accepted === undefined),
  );
  return jobs
    .flatMap(({ id, title }): OpenJob[] => {
      const rows = failing.filter((row) => row.job === id);
      const [worst] = rows;
      // a catalog rule always has a severity
      return worst === undefined ? [] : [{ id, title, severity: worst.severity!, rows }];
    })
    .toSorted((a, b) => rank(a.severity) - rank(b.severity));
}
