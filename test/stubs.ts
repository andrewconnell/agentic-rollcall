// Stub adapters and a run environment that touches no network and no disk.
import { rollcallAdapter } from '../src/adapters/rollcall.ts';
import { loadCatalog } from '../src/catalog.ts';
import { CHECKS } from '../src/rules/index.ts';
import type { RunEnv } from '../src/run.ts';
import type {
  Adapter, CheckResult, Deps, PageStatus, ScannerId, ScannerRun, Source, Status,
} from '../src/types.ts';

// Builders for hand-made catalogs and runs. Every rule is in this one job.
export const JOBS = [{ id: 'job', title: 'Do the job' }];

// one for each id, as every catalog has to list them all
export const SOURCES: Source[] = [
  { id: 'isitagentready', title: 'IsItAgentReady', link: 'https://isitagentready.com/', kind: 'scanner' },
  { id: 'isagentready', title: 'IsAgentReady', link: 'https://isagentready.com/', kind: 'scanner' },
  { id: 'afdocs', title: 'afdocs', link: 'https://afdocs.dev/', kind: 'scanner' },
  { id: 'rollcall', title: 'Rollcall', link: 'https://github.com/andrewconnell/agentic-rollcall', kind: 'scanner' },
  { id: 'ahrefs', title: 'Ahrefs', link: 'https://ahrefs.com/site-audit', kind: 'addon' },
];

export function catalogRule(
  id: string, category: string, scope: string, checks: Record<string, string[]>,
) {
  return {
    id, title: `${id} title`, description: `${id} description`, category, scope,
    job: 'job', severity: 'medium', references: [`https://example.com/${id}`], checks,
    profiles: ['base'], reach: 'local', judges: scope,
  };
}

export function checkResult(
  scanner: ScannerId, checkId: string, status: Status, pages: PageStatus[] = [],
  message = `${checkId} ${status}`,
): CheckResult {
  return { scanner, checkId, status, message, link: null, pages };
}

export function availableRun(scanner: ScannerId, ...checks: CheckResult[]): ScannerRun {
  return {
    scanner, available: true, scope: 'site', headline: null, checks, raw: { from: scanner },
  };
}

export function available(scanner: ScannerId, status: Status = 'pass'): ScannerRun {
  const checkId = loadCatalog().rules.find((rule) => rule.checks[scanner])!.checks[scanner]![0]!;
  const headline = scanner === 'isitagentready'
    ? { kind: 'level' as const, level: 3, name: 'Ready' }
    : { kind: 'score' as const, score: scanner === 'afdocs' ? 91 : 72, grade: 'A' };
  return {
    scanner,
    available: true,
    scope: 'site',
    headline,
    checks: [{ scanner, checkId, status, message: 'stub', link: null, pages: [] }],
    raw: { from: scanner },
  };
}

export function stub(
  id: ScannerId,
  run: Adapter['run'] = async () => available(id),
  sendsUrlsTo: string | null = id === 'afdocs' ? null : `${id}.com`,
): Adapter {
  return {
    id, sendsUrlsTo, run, detail: (raw) => [{ kind: 'note', text: `detail of ${JSON.stringify(raw)}` }],
  };
}

// the own scanner is the real one: it asks only what `deps.fetch` answers
export function stubs(
  over: Partial<Record<ScannerId, Adapter>> = {},
): Record<ScannerId, Adapter> {
  return {
    rollcall: rollcallAdapter(CHECKS, loadCatalog(), '0.0.0'),
    isitagentready: stub('isitagentready'),
    isagentready: stub('isagentready'),
    afdocs: stub('afdocs'),
    ...over,
  };
}

// Stubs that note which of them ran.
export function tracked(): { adapters: Record<ScannerId, Adapter>; called: ScannerId[] } {
  const called: ScannerId[] = [];
  const note = (id: ScannerId) => stub(id, async () => {
    called.push(id);
    return available(id);
  });
  return {
    adapters: stubs({
      isitagentready: note('isitagentready'),
      isagentready: note('isagentready'),
      afdocs: note('afdocs'),
    }),
    called,
  };
}

export function stubEnv(
  { startTimer = () => () => {}, ...over }: Partial<RunEnv & Pick<Deps, 'startTimer'>> = {},
  log: Deps['log'] = () => {},
): RunEnv {
  return {
    adapters: stubs(),
    deps: { fetch: async () => new Response(), sleep: async () => {}, log, startTimer, lookup: async () => [], idle: () => 0, resolve: async () => ['93.184.216.34'] },
    catalog: loadCatalog(),
    fixes: {},
    tool: { name: 'agentic-rollcall', version: '0.0.0' },
    now: new Date('2026-12-29T00:00:00Z'),
    font: '',
    runUrl: null,
    readEnv: () => undefined,
    writeFile: async () => {},
    ...over,
  };
}
