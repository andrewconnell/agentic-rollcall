// Joins what the scanners returned to the rule catalog: one row per rule,
// one cell per scanner. Pure functions, no I/O.
import { RANK } from './adapters/shared.ts';
import type { AddonResult } from './addons/index.ts';
import { ruleFor } from './catalog.ts';
import { shorten } from './render/markdown.ts';
import { DEFAULT_SCANNERS } from './types.ts';
import type {
  AddonReport, Catalog, CatalogRule, Cell, CheckResult, Flag, OwnReport, PageStatus, Report, Row, ScannerId,
  ScannerRun, Status, Tally, Verdict,
} from './types.ts';

type AvailableRun = Extract<ScannerRun, { available: true }>;

function comparable(value: string): string | null {
  const url = URL.parse(value);
  if (url === null) return null;
  url.hash = '';
  url.pathname = url.pathname.replace(/\/$/, '');
  return url.href;
}

// one key for every way to write a page's URL, as sameUrl compares them
export function pageKey(url: string): string {
  return comparable(url) ?? url;
}

// ignores the fragment, a trailing slash and the case of the host
export function sameUrl(a: string, b: string): boolean {
  const left = comparable(a);
  return left !== null && left === comparable(b);
}

function worse(a: Status, b: Status): Status {
  return RANK[b] > RANK[a] ? b : a;
}

// Each page once, under the first URL given.
function mergePages(checks: CheckResult[]): PageStatus[] {
  const pages = new Map<string, PageStatus>();
  for (const next of checks.flatMap((check) => check.pages)) {
    const key = pageKey(next.url);
    const page = pages.get(key) ?? next;
    const worst = worse(page.status, next.status) === page.status ? page : next;
    pages.set(key, { ...worst, url: page.url });
  }
  return [...pages.values()];
}

// one scanner's answer to a rule; `checks` is never empty
function toCell(checks: CheckResult[], siteScope: boolean): Cell {
  const worst = checks.reduce((a, b) => (worse(a.status, b.status) === a.status ? a : b));
  const pages = mergePages(checks);
  return {
    status: worst.status,
    message: worst.message,
    link: worst.link,
    checkIds: [...new Set(checks.map((check) => check.checkId))],
    pages,
    testedPages: pages.length,
    failingPages: pages.filter((page) => page.status === 'fail').length,
    mixed: siteScope && new Set(pages.map((page) => page.status)).size > 1,
  };
}

// skip and error are not verdicts
function verdictOf(cells: Cell[]): Verdict {
  const worst = cells.reduce<Status>((a, cell) => worse(a, cell.status), 'skip');
  return worst === 'pass' || worst === 'warn' || worst === 'fail' ? worst : 'skip';
}

// The pages a passing cell vouches for, which leaves out any page that
// failed below the scanner's own threshold. An answer without pages is about the
// site, which the scanner judged from the primary URL alone.
function passedUrls(cell: Cell, primary: string): string[] {
  if (cell.pages.length === 0) return [primary];
  return cell.pages.filter((page) => page.status === 'pass').map((page) => page.url);
}

// A pass against a fail is a difference of scope only when every failing
// scanner failed pages that no passing scanner passed.
function flagOf(cells: Cell[], primary: string): Flag {
  const failing = cells.filter((cell) => cell.status === 'fail');
  const passing = cells.filter((cell) => cell.status === 'pass');
  if (failing.length === 0 || passing.length === 0) return null;
  const passed = passing.flatMap((cell) => passedUrls(cell, primary));
  const elsewhere = failing.every((cell) => {
    const failed = cell.pages.filter((page) => page.status === 'fail');
    return failed.length > 0
      && !failed.some((page) => passed.some((url) => sameUrl(page.url, url)));
  });
  return elsewhere ? 'scope-difference' : 'disagreement';
}

function availableRuns(runs: ScannerRun[]): AvailableRun[] {
  return runs.filter((run) => run.available);
}

function ruleRow(
  catalog: Catalog, rule: CatalogRule, runs: AvailableRun[], primary: string,
): Row {
  const cells: Row['cells'] = {};
  for (const run of runs) {
    const checks = run.checks.filter(
      (check) => ruleFor(catalog, run.scanner, check.checkId) === rule,
    );
    // `scope` is how the other scanners answer, `judges` how the own one does
    const scope = run.scanner === 'rollcall' ? rule.judges : rule.scope;
    if (checks.length > 0) cells[run.scanner] = toCell(checks, scope === 'site');
  }
  const found = Object.values(cells);
  return {
    ruleId: rule.id,
    title: rule.title,
    category: rule.category,
    job: rule.job,
    severity: rule.severity,
    scope: rule.scope,
    verdict: verdictOf(found),
    flag: flagOf(found, primary),
    references: rule.references,
    cells,
  };
}

// by code unit, so the order does not depend on the runner's locale
function compare(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}

// each unmapped check once, ordered by scanner and then check id; the own
// scanner has none, because its check ids are rule ids
function unmappedChecks(
  catalog: Catalog, runs: AvailableRun[],
): Array<{ scanner: ScannerId; checkId: string; results: CheckResult[] }> {
  return DEFAULT_SCANNERS.flatMap((scanner) => {
    const unmapped = new Map<string, CheckResult[]>();
    for (const check of runs.filter((run) => run.scanner === scanner).flatMap((run) => run.checks)) {
      if (ruleFor(catalog, scanner, check.checkId) !== undefined) continue;
      unmapped.set(check.checkId, [...(unmapped.get(check.checkId) ?? []), check]);
    }
    return [...unmapped]
      .sort(([a], [b]) => compare(a, b))
      .map(([checkId, results]) => ({ scanner, checkId, results }));
  });
}

function unmappedRow(scanner: ScannerId, checkId: string, results: CheckResult[]): Row {
  const cell = toCell(results, false);
  return {
    ruleId: `${scanner}:${checkId}`,
    title: checkId,
    category: 'unmapped',
    severity: null,
    scope: null,
    verdict: verdictOf([cell]),
    flag: null,
    references: [],
    cells: { [scanner]: cell },
  };
}

// An accepted row is counted in `accepted` and nowhere else. That count is
// given only when asked for, so a run without an accept list writes none.
export function tallyOf(rows: Row[], { countAccepted = false } = {}): Tally {
  const tally = { pass: 0, warn: 0, fail: 0, skip: 0, applicable: 0 };
  let accepted = 0;
  for (const row of rows) {
    if (row.accepted) accepted += 1;
    else tally[row.verdict] += 1;
  }
  tally.applicable = tally.pass + tally.warn + tally.fail;
  return countAccepted ? { ...tally, accepted } : tally;
}

/** What the own scanner was asked: `run` holds the ids of the rules it judges. */
export type OwnRun = Omit<OwnReport, 'mixed'> & { run: string[] };

// the own block of the report, and which rules get a row: all of them when
// other scanners judged them too
function ownPart(own: OwnRun, runs: ScannerRun[]): { block: OwnReport; hasRow: (id: string) => boolean } {
  const { run, profiles, leftOut, pages, dropped, unjudged, excluded, notChecked, unusedExclusions } = own;
  const mixed = runs.some(({ scanner }) => scanner !== 'rollcall');
  return {
    block: {
      mixed, profiles, leftOut, pages, ...(dropped !== undefined && { dropped }),
      ...(unjudged !== undefined && { unjudged }),
      excluded, notChecked, unusedExclusions,
    },
    hasRow: (id) => mixed || run.includes(id),
  };
}

// Joins an add-on's findings to rules: those with a rule in the order of the
// catalog, then the others by id. Nothing here looks at the rows, and no
// other function reads the block, so that a finding changes no verdict.
function addonReport(catalog: Catalog, result: AddonResult): AddonReport {
  const { addon } = result;
  if (!result.available) return { addon, available: false, reason: result.reason, asOf: null, note: null, findings: [] };
  const findings = result.findings
    .map((finding) => ({ finding, rule: ruleFor(catalog, addon, finding.id) }))
    .toSorted((a, b) => {
      if (a.rule && b.rule) return catalog.rules.indexOf(a.rule) - catalog.rules.indexOf(b.rule);
      if (a.rule || b.rule) return a.rule ? -1 : 1;
      return compare(a.finding.id, b.finding.id);
    })
    .map(({ finding: { id, message, level, count, countField }, rule }) => ({
      id: shorten(id), message: shorten(message), level: level === null ? null : shorten(level), count, countField,
      rule: rule?.id ?? null,
    }));
  return { addon, available: true, reason: null, asOf: result.asOf, note: result.note ?? null, findings };
}

export function consolidate({ catalog, runs, urls, tool, now, own, addons = [] }: {
  catalog: Catalog;
  runs: ScannerRun[];
  urls: string[];
  tool: Report['tool'];
  now: Date;
  own?: OwnRun;            // only when the own scanner was named
  addons?: AddonResult[];
}): Report {
  const [primary] = urls;
  if (primary === undefined) throw new Error('consolidate needs at least one URL');
  const seen = new Set<ScannerId>();
  for (const { scanner } of runs) {
    if (seen.has(scanner)) throw new Error(`more than one run for scanner '${scanner}'`);
    seen.add(scanner);
  }
  const available = availableRuns(runs);
  const order = (rule: CatalogRule): number => catalog.categories.indexOf(rule.category);
  const part = own === undefined ? null : ownPart(own, runs);
  const rows = catalog.rules
    .filter(({ id }) => part === null || part.hasRow(id))
    .toSorted((a, b) => order(a) - order(b))
    .map((rule) => ruleRow(catalog, rule, available, primary));
  return {
    schemaVersion: 1,
    tool,
    generatedAt: now.toISOString(),
    target: { primary, urls },
    scanners: runs.map((run) => (run.available
      ? {
        scanner: run.scanner, available: true, reason: null,
        scope: run.scope, headline: run.headline,
        ...(run.scopeCount !== undefined && { scopeCount: run.scopeCount }),
        ...(run.unanswered !== undefined && { unanswered: run.unanswered }),
        ...(run.earlierScan !== undefined && { earlierScan: run.earlierScan }),
      }
      : {
        scanner: run.scanner, available: false, reason: run.reason,
        scope: null, headline: null,
      })),
    tally: tallyOf(rows),
    rows,
    unmapped: unmappedChecks(catalog, available)
      .map(({ scanner, checkId, results }) => unmappedRow(scanner, checkId, results)),
    raw: Object.fromEntries(available.map((run) => [run.scanner, run.raw])),
    ...(part !== null && { own: part.block }),
    ...(addons.length > 0 && { addons: addons.map((result) => addonReport(catalog, result)) }),
  };
}

// Where the catalog and the scanners have moved apart: checks no rule maps,
// and mapped ids that a scanner which did run no longer returns.
export function catalogDrift(catalog: Catalog, runs: ScannerRun[]): {
  unmapped: Array<{ scanner: ScannerId; checkId: string }>;
  stale: Array<{ scanner: ScannerId; checkId: string; ruleId: string }>;
} {
  const available = availableRuns(runs);
  const returned = new Map(available.map(
    (run) => [run.scanner, new Set(run.checks.map((check) => check.checkId))],
  ));
  return {
    unmapped: unmappedChecks(catalog, available)
      .map(({ scanner, checkId }) => ({ scanner, checkId })),
    stale: catalog.rules.flatMap((rule) => DEFAULT_SCANNERS.flatMap((scanner) => {
      const ids = returned.get(scanner);
      if (ids === undefined) return [];
      return (rule.checks[scanner] ?? [])
        .filter((checkId) => !ids.has(checkId))
        .map((checkId) => ({ scanner, checkId, ruleId: rule.id }));
    })),
  };
}

// The same drift, read back from a written report: every check id its cells
// carry is one the scanner returned.
export function reportDrift(catalog: Catalog, report: Report): ReturnType<typeof catalogDrift> {
  const rows = [...report.rows, ...report.unmapped];
  const runs = report.scanners.filter((entry) => entry.available).map(({ scanner }): ScannerRun => ({
    scanner,
    available: true,
    scope: 'site',
    headline: null,
    raw: null,
    checks: rows.flatMap(({ cells }) => {
      const found = cells[scanner];
      return (found?.checkIds ?? []).map((checkId) => ({ ...found!, scanner, checkId }));
    }),
  }));
  return catalogDrift(catalog, runs);
}
