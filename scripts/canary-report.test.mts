import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCatalog } from '../src/catalog.ts';
import { consolidate } from '../src/consolidate.ts';
import { DEFAULT_SCANNERS, type CheckResult, type Report, type ScannerRun } from '../src/types.ts';
import { canaryIssueBody } from './canary-report.mts';

const SCRIPT = join(import.meta.dirname, 'canary-report.mts');
const RUN_URL = 'https://github.com/example/repo/actions/runs/1';
const NONE = { unmapped: [], stale: [] };

// Every mapped check, as if each scanner returned exactly the catalog, plus
// the `extra` checks. A scanner in `down` was unavailable.
function reportWith(extra: CheckResult[] = [], down: string[] = []): Report {
  const runs = DEFAULT_SCANNERS.map((scanner): ScannerRun => {
    if (down.includes(scanner)) return { scanner, available: false, reason: 'down' };
    const mapped = loadCatalog().rules.flatMap((rule) => rule.checks[scanner] ?? []);
    const checks: CheckResult[] = mapped.map((checkId) => (
      { scanner, checkId, status: 'pass', message: 'ok', link: null, pages: [] }
    ));
    return {
      scanner, available: true, scope: 'site', headline: null, raw: null,
      checks: [...checks, ...extra.filter((check) => check.scanner === scanner)],
    };
  });
  return consolidate({
    catalog: loadCatalog(), runs, urls: ['https://example.com/'],
    tool: { name: 'agentic-rollcall', version: '0.0.0' }, now: new Date(0),
  });
}

function added(checkId: string, message: string): CheckResult {
  return { scanner: 'afdocs', checkId, status: 'warn', message, link: null, pages: [] };
}

const STALE = { scanner: 'isagentready', checkId: 'old-check', ruleId: 'llms-txt' } as const;

test('gives no body without drift', () => {
  assert.equal(canaryIssueBody(NONE, [], { report: reportWith(), runUrl: RUN_URL }), null);
});

test('gives no body for an unavailable scanner alone', () => {
  const report = reportWith([], ['isagentready']);
  assert.equal(canaryIssueBody(NONE, ['isagentready'], { report, runUrl: RUN_URL }), null);
});

test('tables the unmapped checks and the stale mappings', () => {
  const report = reportWith([added('brand-new', 'Something new')], ['isitagentready']);
  const body = canaryIssueBody(
    { unmapped: [{ scanner: 'afdocs', checkId: 'brand-new' }], stale: [STALE] },
    ['isitagentready'],
    { report, runUrl: RUN_URL },
  );
  assert.ok(body);
  assert.match(body, /^\| afdocs \| brand-new \| warn \| Something new \|$/m);
  assert.match(body, /^\| isagentready \| old-check \| llms-txt \|$/m);
  assert.match(body, /^Not checked this run: isitagentready$/m);
  assert.match(body, /^Scanned URL: https:\/\/example\.com\/$/m);
  assert.ok(body.includes(`Workflow run: ${RUN_URL}`));
});

test('leaves out an empty table, and the lines it has nothing for', () => {
  const body = canaryIssueBody(
    { unmapped: [], stale: [STALE] }, [], { report: reportWith(), runUrl: '' },
  );
  assert.ok(body);
  assert.doesNotMatch(body, /Unmapped checks|Not checked|Workflow run/);
});

test('keeps scanner text from mentioning users or breaking the table', () => {
  const hostile = 'ping @octocat | <img src=x> [a](http://x.test)\nmore';
  const report = reportWith([added('@org/team', hostile)]);
  const body = canaryIssueBody(
    { unmapped: [{ scanner: 'afdocs', checkId: '@org/team' }], stale: [] },
    [],
    { report, runUrl: RUN_URL },
  );
  assert.ok(body);
  assert.doesNotMatch(body, /@[a-z]/i);
  assert.ok(body.includes(
    '| @\u200Borg/team | warn | ping @\u200Boctocat \\| &lt;img src=x&gt; \\[a\\](http://x.test) more |',
  ));
});

test('cuts a long message short', () => {
  const report = reportWith([added('brand-new', 'x'.repeat(5000))]);
  const body = canaryIssueBody(
    { unmapped: [{ scanner: 'afdocs', checkId: 'brand-new' }], stale: [] },
    [],
    { report, runUrl: RUN_URL },
  );
  assert.ok(body && body.length < 1000);
  assert.ok(body.includes(`${'x'.repeat(300)}…`));
});

test('caps the whole body, and says how many rows are left out', () => {
  const ids = Array.from({ length: 400 }, (_, index) => `new-check-${index}`);
  const report = reportWith(ids.map((id) => added(id, 'x'.repeat(5000))));
  const body = canaryIssueBody(
    { unmapped: ids.map((checkId) => ({ scanner: 'afdocs', checkId })), stale: [STALE] },
    [],
    { report, runUrl: RUN_URL },
  );
  assert.ok(body);
  assert.ok(body.length <= 60_000 && body.length > 59_000, String(body.length));
  const kept = body.match(/^\| afdocs \| new-check-/gm)!.length;
  // the stale mapping is a row too
  assert.equal(body.split('\n').at(-1), `${401 - kept} more rows were left out to keep this issue under its size limit.`);
});

test('keeps every row, and adds no line, under the cap', () => {
  const report = reportWith([added('brand-new', 'Something new')]);
  const body = canaryIssueBody(
    { unmapped: [{ scanner: 'afdocs', checkId: 'brand-new' }], stale: [STALE] },
    [],
    { report, runUrl: RUN_URL },
  );
  assert.ok(body);
  assert.doesNotMatch(body, /left out/);
});

function cli(content: unknown): string {
  const dir = mkdtempSync(join(tmpdir(), 'canary-'));
  try {
    const path = join(dir, 'report.json');
    writeFileSync(path, JSON.stringify(content));
    return execFileSync(process.execPath, [SCRIPT, path, RUN_URL], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('prints nothing for a report that matches the catalog', () => {
  assert.equal(cli(reportWith()), '');
});

test('prints the body for a report that has drifted', () => {
  const out = cli(reportWith([added('brand-new', 'Something new')], ['isagentready']));
  assert.match(out, /^\| afdocs \| brand-new \| warn \| Something new \|$/m);
  assert.match(out, /^Not checked this run: isagentready$/m);
});

test('fails on a file that is not a report', () => {
  assert.throws(() => cli({ schemaVersion: 2 }), /not a schema version 1 report/);
});
