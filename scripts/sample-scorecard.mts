// Prints the scorecard of a made-up scan of example.com, drawn by the same
// code as a real one. The project site shows a picture of it:
//   node scripts/sample-scorecard.mts | npm --prefix site run --silent scorecard-image
// Run that again after a change to the scorecard's looks.
import { loadCatalog } from '../src/catalog.ts';
import { consolidate } from '../src/consolidate.ts';
import { renderScorecard } from '../src/render/scorecard.ts';
import { SCANNER_IDS } from '../src/types.ts';
import type { CatalogRule, CheckResult, Headline, RunScope, ScannerId, ScannerRun, Status } from '../src/types.ts';

const URL_ = 'https://example.com/';

// The answers that are not a plain pass or skip, by rule and scanner. The
// messages are written for this sample, not taken from a scanner.
const ANSWERS: Record<string, Partial<Record<ScannerId, [Status, string]>>> = {
  'ai-crawlers-allowed': { isagentready: ['fail', 'robots.txt blocks two AI crawlers.'] },
  'llms-txt': {
    isagentready: ['fail', 'No file at /llms.txt.'],
    afdocs: ['fail', 'llms.txt was not found.'],
  },
  'markdown-negotiation': {
    isitagentready: ['fail', 'The page came back as HTML.'],
    isagentready: ['fail', 'No markdown for an agent that asks for it.'],
    afdocs: ['pass', 'Markdown was returned.'],
  },
  'content-dates': { isagentready: ['warn', 'Some articles show no date.'] },
};

const RUNS: Record<ScannerId, { scope: RunScope; scopeCount?: number; headline: Headline }> = {
  isitagentready: { scope: 'url-list', scopeCount: 1, headline: { kind: 'level', level: 4, name: 'Agent-Integrated' } },
  isagentready: { scope: 'site', headline: { kind: 'score', score: 78, grade: 'C' } },
  afdocs: { scope: 'page-list', scopeCount: 1, headline: { kind: 'score', score: 84, grade: 'B' } },
};

function check(rule: CatalogRule, scanner: ScannerId, checkId: string): CheckResult {
  // low-severity rules are mostly about features a plain site does not
  // have, and nobody can judge the content of an llms.txt that is missing
  const applies = rule.severity !== 'low' && !rule.id.startsWith('llms-txt-');
  const [status, message]: [Status, string] = ANSWERS[rule.id]?.[scanner]
    ?? (applies ? ['pass', 'Fine.'] : ['skip', 'Does not apply.']);
  return { scanner, checkId, status, message, link: null, pages: [] };
}

export function sampleScorecard(): string {
  const catalog = loadCatalog();
  const runs = SCANNER_IDS.map((scanner): ScannerRun => ({
    scanner,
    available: true,
    ...RUNS[scanner],
    checks: catalog.rules.flatMap((rule) => (rule.checks[scanner] ?? []).map((id) => check(rule, scanner, id))),
    raw: null,
  }));
  const report = consolidate({
    catalog,
    runs,
    urls: [URL_],
    tool: { name: 'agentic-rollcall', version: '0.0.0' },
    now: new Date('2027-01-04T13:00:00Z'),
  });
  return renderScorecard(report, {
    detail: {},
    failingPagesCap: 10,
    catalog,
    fullReport: 'Full report: [report.html](report.html)',
  });
}

if (import.meta.main) process.stdout.write(sampleScorecard());
