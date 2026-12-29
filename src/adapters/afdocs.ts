// afdocs is a library, so this scan runs here: it fetches the pages itself.
// A config file in the afdocs shape chooses the pages, checks and options.
import { computeScore, DEFAULT_OPTIONS, runChecks } from 'afdocs';
import type {
  AgentDocsConfig, CheckScore, ReportResult, RunnerOptions, ScoreResult, TagScore,
} from 'afdocs';
import { computeTagScores } from 'afdocs/scoring';
import type { Adapter, CheckResult, Deps, ScannerRun, ScanInput, Status } from '../types.ts';
import { inline, shorten } from '../render/markdown.ts';
import { cell, isObject, points, RANK, text } from './shared.ts';

type Runner = typeof runChecks;

const STATUSES = new Map<unknown, Status>(
  (['pass', 'warn', 'fail', 'skip', 'error'] as const).map((status) => [status, status]),
);

function toStatus(value: unknown): Status {
  return STATUSES.get(value) ?? 'error';
}

// The checks for which a page that gave no answer is a page without
// markdown. The others leave a page with an `error` out of their verdict,
// whatever status they give it. No field of a report says which a check
// does; test/adapters/afdocs-unread-pages.test.ts holds this list to afdocs.
const COUNT_UNREAD = new Set(['markdown-url-support', 'content-negotiation']);

// a page in a check's details that the check's own verdict covers
function isJudgedPage(checkId: string, value: unknown): value is { url: string } {
  return isObject(value) && typeof value.url === 'string'
    && (!value.error || COUNT_UNREAD.has(checkId));
}

// Each check keeps its pages in `details`, under a name and with a verdict
// field of its own. Only the scoring by tag gives them one shape, so a
// report without tags is scored here as if all its pages had one.
function untaggedScores(report: ReportResult): TagScore[] {
  const results = report.results
    .filter(({ status }) => status !== 'skip' && status !== 'error')
    .map((result) => ({
      ...result,
      details: Object.fromEntries(Object.entries(result.details ?? {}).map(
        ([key, value]) => [key, Array.isArray(value) ? value.filter((page) => isJudgedPage(result.id, page)) : value],
      )),
    }));
  // every list holds judged pages only by now
  const urls = results
    .flatMap(({ details }) => Object.values(details).filter(Array.isArray).flat() as Array<{ url: string }>)
    .map(({ url }) => url);
  // the weights change the score only, which is not used
  const weight = { effectiveWeight: 1 } as CheckScore;
  return Object.values(computeTagScores(
    { ...report, results, urlTags: Object.fromEntries(urls.map((url) => [url, 'untagged'])) },
    Object.fromEntries(results.map(({ id }) => [id, weight])),
  ) ?? {});
}

// The pages of each check, once per URL, with the worst status.
function pagesByCheck(tags: TagScore[]): Map<string, Map<string, Status>> {
  const checks = new Map<string, Map<string, Status>>();
  for (const tag of tags) {
    for (const { checkId, pages } of tag.checks) {
      const urls = checks.get(checkId) ?? new Map<string, Status>();
      checks.set(checkId, urls);
      for (const page of pages) {
        const status = toStatus(page.status);
        const before = urls.get(page.url);
        if (before === undefined || RANK[status] > RANK[before]) urls.set(page.url, status);
      }
    }
  }
  return checks;
}

// afdocs passes some checks on a threshold, so the status is its own and
// the pages never change it: a check that passes can name pages that fail.
export function toChecks(report: ReportResult, score: ScoreResult): CheckResult[] {
  const found = pagesByCheck(
    score.tagScores ? Object.values(score.tagScores) : untaggedScores(report),
  );
  return report.results.map(({ id, status, message }) => ({
    scanner: 'afdocs',
    checkId: id,
    status: toStatus(status),
    message,
    link: report.checkDefinitions?.[id]?.specUrl ?? null,
    pages: [...(found.get(id) ?? [])].map(([url, page]) => ({ url, status: page })),
  }));
}

// Only what the config sets: an `undefined` would hide an afdocs default.
function runnerOptions(config: Partial<AgentDocsConfig>): Partial<RunnerOptions> {
  const { checks, skipChecks, options = {}, pages } = config;
  const { thresholds, transferThresholds } = options;
  return {
    ...options,
    // afdocs replaces these whole, so a config may set one bound only
    ...(thresholds && { thresholds: { ...DEFAULT_OPTIONS.thresholds, ...thresholds } }),
    ...(transferThresholds && {
      transferThresholds: { ...DEFAULT_OPTIONS.transferThresholds, ...transferThresholds },
    }),
    ...(checks && { checkIds: checks }),
    ...(skipChecks && { skipCheckIds: skipChecks }),
    ...(pages && { curatedPages: pages, samplingStrategy: 'curated' as const }),
  };
}

async function run(runner: Runner, input: ScanInput, deps: Deps): Promise<ScannerRun> {
  try {
    const config = input.afdocsConfig ?? {};
    const report = await runner(config.url ?? input.urls[0]!, runnerOptions(config));
    const score = computeScore(report);
    return {
      scanner: 'afdocs',
      available: true,
      scope: 'page-list',
      ...(report.testedPages !== undefined && { scopeCount: report.testedPages }),
      headline: { kind: 'score', score: score.overall, grade: score.grade },
      checks: toChecks(report, score),
      raw: { report, score },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    deps.log(`afdocs: scan failed: ${reason}`);
    return { scanner: 'afdocs', available: false, reason };
  }
}

function sectionTable(tags: unknown): string[] {
  if (!isObject(tags)) return [];
  const rows = Object.entries(tags).flatMap(([tag, value]) =>
    isObject(value)
      ? [`| ${cell(tag)} | ${points(value.score)} | ${cell(value.grade)} | ${points(value.pageCount)} |`]
      : [],
  );
  if (rows.length === 0) return [];
  return [
    '### Score by section', '',
    '| Section | Score | Grade | Pages |', '| --- | --- | --- | --- |',
    ...rows, '',
  ];
}

function diagnosticList(diagnostics: unknown): string[] {
  if (!Array.isArray(diagnostics)) return [];
  const items = diagnostics.filter(isObject).flatMap((item) => {
    const resolution = inline(shorten(text(item.resolution)));
    return [
      `- **${inline(shorten(text(item.severity)))}:** ${inline(shorten(text(item.message)))}`,
      ...(resolution === '' ? [] : [`  - What to do: ${resolution}`]),
    ];
  });
  return items.length === 0 ? [] : ['### Diagnostics', '', ...items, ''];
}

function renderDetail(raw: unknown): string {
  const score = isObject(raw) ? raw.score : undefined;
  if (!isObject(score)) return '';
  return [...sectionTable(score.tagScores), ...diagnosticList(score.diagnostics)].join('\n');
}

export function createAfdocs(runner: Runner): Adapter {
  return {
    id: 'afdocs',
    sendsUrlsTo: null,
    run: (input, deps) => run(runner, input, deps),
    renderDetail,
  };
}

export const afdocs: Adapter = createAfdocs(runChecks);
