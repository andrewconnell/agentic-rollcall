import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadCatalog } from '../src/catalog.ts';
import { consolidate } from '../src/consolidate.ts';
import { DEFAULT_SCANNERS, type CheckResult, type Report, type ScannerId, type ScannerRun, type Status } from '../src/types.ts';
import { canaryIssueBody, differences, differencesSummary } from './canary-report.mts';

const SCRIPT = join(import.meta.dirname, 'canary-report.mts');
const RUN_URL = 'https://github.com/example/repo/actions/runs/1';
const NONE = { unmapped: [], stale: [] };

// Every mapped check, as if each scanner returned exactly the catalog, plus
// the `extra` checks. A scanner in `down` was unavailable. With `own`, the own
// scanner ran too and gave those results.
function reportWith(extra: CheckResult[] = [], down: string[] = [], own?: CheckResult[]): Report {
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
  if (own !== undefined) {
    runs.push(down.includes('rollcall')
      ? { scanner: 'rollcall', available: false, reason: 'ping @octocat | <b>\nno' }
      : { scanner: 'rollcall', available: true, scope: 'page-list', headline: null, raw: null, checks: own });
  }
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

function cli(content: unknown, flag: string[] = []): string {
  const dir = mkdtempSync(join(tmpdir(), 'canary-'));
  try {
    const path = join(dir, 'report.json');
    writeFileSync(path, JSON.stringify(content));
    const args = flag.length > 0 ? [...flag, path] : [path, RUN_URL];
    return execFileSync(process.execPath, [SCRIPT, ...args], {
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

function own(checkId: string, status: Status, message = `own ${status}`): CheckResult {
  return { scanner: 'rollcall', checkId, status, message, link: null, pages: [] };
}

// the scanners whose checks the catalog maps to a rule
function mappers(ruleId: string): ScannerId[] {
  const { checks } = loadCatalog().rules.find((rule) => rule.id === ruleId)!;
  return DEFAULT_SCANNERS.filter((scanner) => checks[scanner] !== undefined);
}

// the report with another status for every scanner but the own one, on one rule
function othersSay(report: Report, ruleId: string, status: Status): Report {
  const { cells } = report.rows.find((row) => row.ruleId === ruleId)!;
  for (const scanner of mappers(ruleId)) cells[scanner]!.status = status;
  return report;
}

const NO_DIFFERENCE = 'The own scanner gave no verdict that differs from another scanner\u2019s.'.replace('\u2019', "'");
const HEADING = '## Where the own scanner differs';
const NOTE = 'For information: two readings of one standard can differ, and nothing here has to be fixed.';

test('counts another verdict as a difference, with only the scanners that differ', () => {
  const report = reportWith([], [], [own('llms-txt', 'fail')]);
  const [first, ...rest] = differences(report);
  assert.equal(rest.length, 0);
  assert.equal(first!.ruleId, 'llms-txt');
  assert.equal(first!.own.status, 'fail');
  assert.deepEqual(first!.others.map(({ scanner }) => scanner), mappers('llms-txt'));
  const [agreeing, differing] = mappers('llms-txt');
  report.rows.find((row) => row.ruleId === 'llms-txt')!.cells[agreeing!]!.status = 'fail';
  assert.deepEqual(differences(report)[0]!.others.map(({ scanner }) => scanner), [differing]);
});

test('counts warn against pass as a difference', () => {
  assert.equal(differences(reportWith([], [], [own('llms-txt', 'warn')])).length, 1);
});

test('counts no difference where a side has the same verdict or none', () => {
  assert.deepEqual(differences(reportWith([], [], [own('llms-txt', 'pass')])), []);
  for (const status of ['skip', 'error'] as const) {
    assert.deepEqual(differences(reportWith([], [], [own('llms-txt', status)])), [], status);
    const report = othersSay(reportWith([], [], [own('llms-txt', 'fail')]), 'llms-txt', status);
    assert.deepEqual(differences(report), [], status);
  }
  // an empty cell: the own scanner ran no check, or is the only one with one
  assert.deepEqual(differences(reportWith([], [], [])), []);
  assert.deepEqual(differences(reportWith([], mappers('llms-txt'), [own('llms-txt', 'fail')])), []);
  assert.deepEqual(differences(reportWith()), []);
});

test('lists the differences in the order of the report rows', () => {
  const report = reportWith([], [], [own('sitemap', 'fail'), own('llms-txt', 'fail'), own('robots-txt', 'fail')]);
  const order = report.rows.map((row) => row.ruleId);
  const found = differences(report).map(({ ruleId }) => ruleId);
  assert.equal(found.length, 3);
  assert.deepEqual(found, order.filter((id) => found.includes(id)));
});

test('gives no body, and prints nothing, for differences without drift', () => {
  const report = reportWith([], [], [own('llms-txt', 'fail')]);
  assert.equal(canaryIssueBody(NONE, [], { report, runUrl: RUN_URL }), null);
  assert.equal(cli(report), '');
});

test('puts the differences last in the body of a drift', () => {
  const report = reportWith([added('brand-new', 'Something new')], [], [own('llms-txt', 'fail', 'no file')]);
  const body = canaryIssueBody(
    { unmapped: [{ scanner: 'afdocs', checkId: 'brand-new' }], stale: [STALE] }, [], { report, runUrl: RUN_URL },
  );
  assert.ok(body);
  const others = mappers('llms-txt').map((scanner) => `${scanner}: pass`).join(', ');
  assert.ok(body.endsWith([
    HEADING, '', NOTE, '',
    '| Rule | rollcall | Other scanners | What rollcall found |', '| --- | --- | --- | --- |',
    `| llms-txt | fail | ${others} | no file |`, '',
  ].join('\n')), body);
});

const HOSTILE = 'ping @octocat | <img src=x> [x](javascript:1) ``` `code\nmore';
const HARMLESS = 'ping @\u200Boctocat \\| &lt;img src=x&gt; \\[x\\](javascript:1) ``` `code more |';

test('makes the text of an own message harmless, in the issue and in the summary', () => {
  const report = reportWith([added('brand-new', 'Something new')], [], [own('llms-txt', 'fail', HOSTILE)]);
  const body = canaryIssueBody(
    { unmapped: [{ scanner: 'afdocs', checkId: 'brand-new' }], stale: [] }, [], { report, runUrl: RUN_URL },
  );
  for (const text of [body!, differencesSummary(report)]) {
    assert.ok(text.includes(HARMLESS), text);
    assert.doesNotMatch(text, /@[a-z]|<img/i);
  }
});

test('drops a difference before a drift row under the cap', () => {
  const ids = Array.from({ length: 400 }, (_, index) => `new-check-${index}`);
  const rules = loadCatalog().rules.filter((rule) => mappers(rule.id).length > 0);
  const report = reportWith(
    ids.map((id) => added(id, 'x'.repeat(5000))), [], rules.map((rule) => own(rule.id, 'fail', 'y'.repeat(5000))),
  );
  const found = differences(report).length;
  const unmapped = (count: number) => ids.slice(0, count).map((checkId) => ({ scanner: 'afdocs' as const, checkId }));
  const full = canaryIssueBody({ unmapped: unmapped(400), stale: [STALE] }, [], { report, runUrl: RUN_URL })!;
  assert.doesNotMatch(full, /llms-txt \| fail|Where the own scanner differs/);
  const kept = full.match(/^\| afdocs \| new-check-/gm)!.length;
  assert.equal(full.split('\n').at(-1), `${401 + found - kept} more rows were left out to keep this issue under its size limit.`);
  // with room for every drift row, some differences stay and the rest are counted
  const some = canaryIssueBody({ unmapped: unmapped(150), stale: [STALE] }, [], { report, runUrl: RUN_URL })!;
  assert.ok(some.length <= 60_000);
  assert.equal(some.match(/^\| afdocs \| new-check-/gm)!.length, 150);
  assert.match(some, /^\| isagentready \| old-check \| llms-txt \|$/m);
  const shown = some.match(/^\| [\w-]+ \| fail \|/gm)!.length;
  assert.ok(shown > 0 && shown < found, `${shown} of ${found}`);
  assert.match(some, new RegExp(`\n${found - shown} more rows? (was|were) left out`));
});

test('cuts the summary at the same cap', () => {
  const rules = loadCatalog().rules.filter((rule) => mappers(rule.id).length > 0);
  const report = reportWith([], [], rules.map((rule) => own(rule.id, 'fail', '@'.repeat(5000))));
  const found = differences(report).length;
  const summary = differencesSummary(report);
  assert.ok(summary.length <= 60_000, String(summary.length));
  const shown = summary.match(/^\| [\w-]+ \| fail \|/gm)!.length;
  assert.ok(shown < found);
  assert.equal(summary.split('\n').at(-1), `${found - shown} more rows were left out to keep this summary under its size limit.`);
});

test('prints the summary for a report with differences', () => {
  const report = reportWith([], [], [own('llms-txt', 'fail', 'no file')]);
  const out = cli(report, ['--differences']);
  assert.equal(out, differencesSummary(report));
  assert.ok(out.startsWith(`${HEADING}\n\n${NOTE}\n\n| Rule | rollcall |`), out);
});

test('says that there is no difference', () => {
  assert.equal(cli(reportWith([], [], [own('llms-txt', 'pass')]), ['--differences']), NO_DIFFERENCE);
});

test('says that the own scanner was unavailable, with its reason made harmless', () => {
  const report = reportWith([], ['rollcall'], []);
  const out = cli(report, ['--differences']);
  assert.equal(out, 'The own scanner was unavailable: ping @\u200Boctocat | &lt;b&gt; no');
});
