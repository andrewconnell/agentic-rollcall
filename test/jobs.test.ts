import { expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog.ts';
import { jobsOf } from '../src/jobs.ts';
import type { Report, Row } from '../src/types.ts';
import { recorded } from './render/report-fixture.ts';

const jobs = ['a', 'b', 'c'].map((id) => ({ id, title: `Do ${id}` }));

function row(job: string, severity: Row['severity'], extra: Partial<Row> = {}): Row {
  return {
    ruleId: `${job}-${severity}`, title: job, category: 'content', job, severity, scope: 'site',
    verdict: 'fail', flag: null, references: [], cells: {}, ...extra,
  };
}

function report(rows: Row[]): Report {
  return { ...recorded<Report>('report.json'), rows };
}

it('groups the open failures, the most severe job first, then in catalog order', () => {
  const open = jobsOf(report([
    row('c', 'medium'), row('b', 'medium'), row('a', 'low'), row('c', 'high'),
  ]), jobs);
  expect(open.map(({ id, title, severity, rows }) => [id, title, severity, rows.map((found) => found.ruleId)]))
    .toEqual([
      ['c', 'Do c', 'high', ['c-high', 'c-medium']],
      ['b', 'Do b', 'medium', ['b-medium']],
      ['a', 'Do a', 'low', ['a-low']],
    ]);
});

it('puts jobs of equal severity in catalog order, not in the order of the rows', () => {
  const open = jobsOf(report([row('c', 'low'), row('a', 'low')]), jobs);
  expect(open.map(({ id }) => id)).toEqual(['a', 'c']);
});

it('leaves out rules that pass, warn, are skipped or are accepted', () => {
  expect(jobsOf(report([
    row('a', 'high', { verdict: 'pass' }),
    row('a', 'high', { verdict: 'warn' }),
    row('b', 'high', { verdict: 'skip' }),
    row('c', 'high', { accepted: { reason: 'On purpose.' } }),
  ]), jobs)).toEqual([]);
});

it('groups the open warnings in the same way when asked', () => {
  const rows = [
    row('b', 'low', { verdict: 'warn' }),
    row('b', 'high', { verdict: 'warn' }),
    row('a', 'medium', { verdict: 'warn' }),
    row('a', 'high'),
    row('c', 'high', { verdict: 'warn', accepted: { reason: 'On purpose.' } }),
  ];
  const ids = (open: ReturnType<typeof jobsOf>) => open.map(({ id, severity, rows: found }) => [id, severity, found.map(({ ruleId }) => ruleId)]);
  expect(ids(jobsOf(report(rows), jobs, 'warn'))).toEqual([
    ['b', 'high', ['b-high', 'b-low']],
    ['a', 'medium', ['a-medium']],
  ]);
  expect(ids(jobsOf(report(rows), jobs))).toEqual([['a', 'high', ['a-high']]]);
});

it('puts every failure of the recorded report in one job', () => {
  const recordedReport = recorded<Report>('report.json');
  const open = jobsOf(recordedReport, loadCatalog().jobs);
  expect(open).toHaveLength(8);
  expect(open.flatMap(({ rows }) => rows)).toHaveLength(recordedReport.tally.fail);
});
