// One scan from checked options to the report files, shared by the action
// and the CLI. Every side effect comes in through RunEnv.
import { lookup as resolveHost } from 'node:dns/promises';
import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { applyAcceptList, problemMessages } from './accept.ts';
import { afdocs } from './adapters/afdocs.ts';
import { isagentready } from './adapters/isagentready.ts';
import { isitagentready } from './adapters/isitagentready.ts';
import { rollcallAdapter, type RollcallRaw } from './adapters/rollcall.ts';
import type { ReadEnv } from './addons/addon.ts';
import { runAddons } from './addons/index.ts';
import { loadCatalog } from './catalog.ts';
import { consolidate, type OwnRun } from './consolidate.ts';
import { loadFixes, type FixEntries } from './fixes.ts';
import type { Options } from './inputs.ts';
import type { OwnOptions } from './own/config.ts';
import { createLookup, liveTransport } from './own/dns.ts';
import { selectRules } from './own/select.ts';
import { renderBadge } from './render/badge.ts';
import { renderHtml } from './render/html.ts';
import { renderJson } from './render/json.ts';
import { link } from './render/markdown.ts';
import { droppedWords, MIXED_NOTE, unjudgedWords } from './render/own.ts';
import { fixPrompts, renderFixPrompts } from './render/prompts.ts';
import {
  renderBrief, renderFailingPages, renderScorecard, renderSummary, type ScorecardOptions,
} from './render/scorecard.ts';
import { CHECKS } from './rules/index.ts';
import type {
  Adapter, Catalog, Deps, Detail, DetailBlock, Report, ScanInput, ScannerId, ScannerRun,
} from './types.ts';

// Read when it runs, not bundled in: a release bumps package.json, and
// the committed bundles must not change with it. src/ and dist/ both
// sit one level below package.json.
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

// likewise a file, so that the bundles do not hold it twice
const FONT = new URL('../assets/sora-latin-wght-normal.woff2', import.meta.url);

export const TOOL = { name: 'agentic-rollcall', version };

// pages a scorecard lists for each rule; failing-pages.md has them all
const FAILING_PAGES_CAP = 10;

// accepted rules the log names; the scorecard lists them all
const LOGGED_RULES_CAP = 20;

// how long a scanner gets before it is recorded as unavailable; those
// that read a whole site from here are given longer than the hosted ones
const DEADLINE_MINUTES: Record<ScannerId, number> = {
  isitagentready: 10, isagentready: 10, afdocs: 45, rollcall: 30,
};

// how long an abandoned scan may hold the process open after the run
const EXIT_GRACE_MS = 5000;

export interface RunEnv {
  adapters: Record<ScannerId, Adapter>;
  deps: Deps;
  catalog: Catalog;
  fixes: FixEntries;          // how to fix a rule, by rule id
  tool: Report['tool'];
  now: Date;
  font: string;               // of the HTML report, base64
  runUrl: string | null;      // the workflow run's page, null outside a workflow
  readEnv: ReadEnv;           // where an add-on's secret comes from
  writeFile: (path: string, data: string) => Promise<void>;
}

export interface RunResult {
  report: Report;
  scorecard: string;
  brief: string;              // the top of the scorecard, for a terminal
  summary: string;            // the scorecard for a job summary, short enough for one
  files: {
    json: string; scorecard: string; html: string; badge: string; failingPages: string; fixPrompts: string;
  };
  exitCode: 0 | 1;
  failure: string | null;     // why the exit code is 1
}

export function liveEnv(log: (line: string) => void): RunEnv {
  const catalog = loadCatalog();
  const startTimer: Deps['startTimer'] = (ms, expire) => {
    const timer = setTimeout(expire, ms);
    return () => clearTimeout(timer);
  };
  return {
    adapters: {
      isitagentready, isagentready, afdocs, rollcall: rollcallAdapter(CHECKS, catalog, version),
    },
    deps: {
      fetch: globalThis.fetch,
      sleep: (ms) => sleep(ms),
      log,
      startTimer,
      idle: () => performance.eventLoopUtilization().idle,
      lookup: createLookup(liveTransport, startTimer),
      resolve: async (host) => (await resolveHost(host, { all: true })).map(({ address }) => address),
    },
    catalog,
    fixes: loadFixes(),
    tool: TOOL,
    now: new Date(),
    font: readFileSync(FONT, 'base64'),
    runUrl: null,
    readEnv: (name) => process.env[name],
    writeFile: async (path, data) => {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, data);
    },
  };
}

// Ends the program. A scan given up on at its deadline still runs, so
// after a grace period the process is made to exit; the timer itself
// does not keep it alive.
export function finish(
  code: number,
  proc: { exitCode?: number | string | null | undefined; exit: () => never } = process,
): void {
  proc.exitCode = code;
  setTimeout(() => proc.exit(), EXIT_GRACE_MS).unref();
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function scan(adapter: Adapter, input: ScanInput, env: RunEnv): Promise<ScannerRun> {
  const minutes = DEADLINE_MINUTES[adapter.id];
  let cancel!: () => void;      // set by the executor below, which runs at once
  const expired = new Promise<never>((_, reject) => {
    cancel = env.deps.startTimer(minutes * 60_000, () => {
      reject(new Error(`no result within the ${minutes} minute limit`));
    });
  });
  try {
    return await Promise.race([adapter.run(input, env.deps), expired]);
  } catch (error) {
    const reason = reasonOf(error);
    env.deps.log(`${adapter.id}: scan failed: ${reason}`);
    return { scanner: adapter.id, available: false, reason };
  } finally {
    cancel();
  }
}

// What the own scanner was asked. A run that is unavailable chose no
// pages, but the rules it was to judge are known without one.
function ownRun(own: OwnOptions, runs: ScannerRun[], catalog: Catalog): OwnRun {
  const found = runs.find(({ scanner }) => scanner === 'rollcall');
  if (found?.available) {
    const { pages, dropped, unjudged, selection } = found.raw as RollcallRaw;
    return {
      ...selection, profiles: own.profiles, pages: pages.length, ...(dropped > 0 && { dropped }),
      ...(unjudged !== undefined && { unjudged }),
    };
  }
  const selection = selectRules(catalog, own, (id) => CHECKS.has(id));
  return { ...selection, run: selection.run.map(({ id }) => id), profiles: own.profiles, pages: 0 };
}

// Where the full report is, for a reader of the job summary: not beside it,
// as for a reader of the file. The caller's workflow may keep it or not,
// and the action cannot know.
function reportPlace(runUrl: string | null): string {
  const artifacts = "this run's artifacts";
  const place = runUrl === null ? artifacts : link(artifacts, `${runUrl}#artifacts`);
  return `Full report: \`report.html\`, in ${place} if your workflow keeps it.`;
}

// a scanner's extra section is not worth losing the report over
function detailOf(
  adapter: Adapter, raw: unknown, primary: string, log: Deps['log'],
): DetailBlock[] {
  try {
    return adapter.detail(raw, primary);
  } catch (error) {
    log(`${adapter.id}: detail not rendered: ${reasonOf(error)}`);
    return [];
  }
}

// What the accept list did, by rule and scanner id: a reason and a message
// are left to the report.
function logAccepted({ rows, tally, acceptList }: Report, log: Deps['log']): void {
  const { unused, unmatchedPins } = acceptList!;
  const count = tally.accepted!;
  const ids = rows.filter((row) => row.accepted !== undefined).map((row) => row.ruleId);
  const named = ids.slice(0, LOGGED_RULES_CAP).join(', ');
  const more = count > LOGGED_RULES_CAP ? ` and ${count - LOGGED_RULES_CAP} more` : '';
  log(`accept-file: ${count} ${count === 1 ? 'rule' : 'rules'} accepted${count > 0 ? `: ${named}${more}` : ''}`);
  for (const rule of unused) {
    log(rows.find(({ ruleId }) => ruleId === rule)?.verdict === 'pass'
      ? `accept-file: '${rule}' passes, so its entry may no longer be needed`
      : `accept-file: '${rule}' was not judged this run, so its entry was not used`);
  }
  for (const rule of new Set(unmatchedPins.map((pin) => pin.rule))) {
    const scanners = new Set(unmatchedPins.filter((pin) => pin.rule === rule).map((pin) => pin.scanner));
    log(`accept-file: '${rule}' is not accepted, its pin does not match: ${[...scanners].join(', ')}`);
  }
}

// What leaves for a hosted scanner, named before anything does.
function sending(id: ScannerId, host: string, urls: string[]): string {
  return id === 'isagentready'
    ? `${id}: sending the first URL to ${host}, which scans its site`
    : `${id}: sending ${urls.length} ${urls.length === 1 ? 'URL' : 'URLs'} to ${host}`;
}

export async function run(options: Options, env: RunEnv): Promise<RunResult> {
  const { urls, afdocsConfig, own } = options;
  const adapters = options.scanners.map((id) => env.adapters[id]);
  for (const { id, sendsUrlsTo } of adapters) {
    if (sendsUrlsTo !== null) env.deps.log(sending(id, sendsUrlsTo, urls));
  }
  if (own !== null) {
    env.deps.log(`rollcall: checking ${own.site} from this machine; no URL is sent to a scanning service`);
    if (adapters.length > 1) env.deps.log(MIXED_NOTE);
  }

  const [runs, addons] = await Promise.all([
    Promise.all(adapters.map((adapter) => scan(adapter, { urls, afdocsConfig, own }, env))),
    own === null ? [] : runAddons(own, env.deps, env.readEnv),
  ]);
  const consolidated = consolidate({
    catalog: env.catalog, runs, urls, tool: env.tool, now: env.now, addons,
    ...(own !== null && { own: ownRun(own, runs, env.catalog) }),
  });
  if (consolidated.own !== undefined) {
    for (const words of [droppedWords(consolidated.own), unjudgedWords(consolidated.own)]) {
      if (words !== null) env.deps.log(`rollcall: ${words}`);
    }
  }
  const report = options.acceptList === null
    ? consolidated
    : applyAcceptList(consolidated, options.acceptList, problemMessages(env.catalog, runs));
  if (options.acceptList !== null) logAccepted(report, env.deps.log);
  const detail: Detail = Object.fromEntries(runs.flatMap((found) => (found.available
    ? [[
      found.scanner,
      detailOf(env.adapters[found.scanner], found.raw, report.target.primary, env.deps.log),
    ]]
    : [])));
  const rendering: ScorecardOptions = {
    detail,
    failingPagesCap: FAILING_PAGES_CAP,
    catalog: env.catalog,
    fullReport: 'Full report: [report.html](report.html)',
  };
  const scorecard = renderScorecard(report, rendering);

  const files = {
    json: join(options.outputDir, 'report.json'),
    scorecard: join(options.outputDir, 'scorecard.md'),
    html: join(options.outputDir, 'report.html'),
    badge: join(options.outputDir, 'badge.svg'),
    failingPages: join(options.outputDir, 'failing-pages.md'),
    fixPrompts: join(options.outputDir, 'fix-prompts.md'),
  };
  const prompts = fixPrompts(report, { catalog: env.catalog, fixes: env.fixes });
  await env.writeFile(files.json, renderJson(report));
  await env.writeFile(files.scorecard, scorecard);
  await env.writeFile(files.html, renderHtml(report, {
    detail, catalog: env.catalog, font: env.font, prompts,
  }));
  await env.writeFile(files.badge, renderBadge(report));
  await env.writeFile(files.failingPages, renderFailingPages(report));
  await env.writeFile(files.fixPrompts, renderFixPrompts(report, prompts));

  const brief = renderBrief(report, rendering);
  const summary = renderSummary(report, {
    ...rendering, fullReport: reportPlace(env.runUrl), path: files.scorecard,
  });
  const { fail } = report.tally;
  const failure = options.failOn === 'fail' && fail > 0
    ? `${fail} ${fail === 1 ? 'rule fails' : 'rules fail'}, and fail-on is fail. See "Fix first" in the scorecard: ${files.scorecard}`
    : null;
  return {
    report, scorecard, brief, summary, files, exitCode: failure === null ? 0 : 1, failure,
  };
}
