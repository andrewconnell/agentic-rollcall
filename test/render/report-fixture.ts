// The three recorded scans, run through the real adapters with the network
// stubbed, then consolidated with the bundled catalog. A test file that
// builds the report must mock `computeScore`, as report-fixture.test.ts does.
import { readFileSync } from 'node:fs';
import { createAfdocs } from '../../src/adapters/afdocs.ts';
import { isagentready } from '../../src/adapters/isagentready.ts';
import { isitagentready } from '../../src/adapters/isitagentready.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { consolidate, type OwnRun } from '../../src/consolidate.ts';
import type { FixEntries } from '../../src/fixes.ts';
import type { Adapter, Deps, Detail, Report, ScannerRun, Status } from '../../src/types.ts';
import { checkResult } from '../stubs.ts';

export function recorded<T>(path: string): T {
  return JSON.parse(readFileSync(new URL(`../fixtures/${path}`, import.meta.url), 'utf8')) as T;
}

// Answers the calls in order.
function deps(...answers: unknown[]): Deps {
  const queue = [...answers];
  return {
    fetch: async () => {
      const answer = queue.shift();
      return answer instanceof Response ? answer : new Response(JSON.stringify(answer));
    },
    sleep: async () => {},
    log: () => {},
    startTimer: () => () => {},
    lookup: async () => [], idle: () => 0, resolve: async () => ['93.184.216.34'],
  };
}

export async function recordedRuns(): Promise<{
  urls: string[];
  runs: ScannerRun[];
  detail: Detail;
}> {
  const home = recorded('isitagentready/home.json');
  const article = recorded<{ targetUrl: string }>('isitagentready/article.json');
  const completed = recorded('isagentready/completed.json');
  const afdocs = recorded<{ report: never }>('afdocs/report.json');
  const started = new Response(
    JSON.stringify({ id: 'scan', domain: 'andrewconnell.com', status: 'pending' }),
    { status: 202 },
  );
  const urls = ['https://www.andrewconnell.com/', article.targetUrl];
  const input = { urls, afdocsConfig: null, own: null };

  const scans: Array<[Adapter, Deps]> = [
    [isitagentready, deps(home, article)],
    [isagentready, deps(started, completed)],
    [createAfdocs(async () => afdocs.report), deps()],
  ];
  const runs = await Promise.all(scans.map(([adapter, stubs]) => adapter.run(input, stubs)));

  const detail = Object.fromEntries(scans.map(([adapter], index) => {
    const run = runs[index]!;
    return [adapter.id, run.available ? adapter.detail(run.raw, urls[0]!) : []];
  }));
  return { urls, runs, detail };
}

export async function buildReport(): Promise<{
  report: Report;
  detail: Detail;
}> {
  const { urls, runs, detail } = await recordedRuns();
  const report = consolidate({
    catalog: loadCatalog(),
    runs,
    urls,
    tool: { name: 'agentic-rollcall', version: '0.0.0' },
    now: new Date('2026-12-29T00:00:00Z'),
  });
  return { report, detail };
}

// Made-up entries, so that a new entry in catalog/fixes/ changes no snapshot.
export const FIXES: FixEntries = {
  'image-alt-text': {
    fix: '1. Give each image an alt attribute.\n\n```html\n<img src="chart.png" alt="Sales by month">\n```',
    check: '```sh\ncurl https://example.com/\n```\n\nEvery `img` in the answer has an `alt` attribute.',
  },
  'link-headers': {
    fix: 'Send a `Link` header with the home page.',
    check: 'Ask for the headers of the home page. The answer has the `Link` header.',
  },
};

// A local site, so the rules that need the public one are not checked.
export const OWN_SITE = 'http://localhost:4000/';
const onPages = (home: Status, about: Status, blog: Status) => [
  { url: OWN_SITE, status: home },
  { url: `${OWN_SITE}about`, status: about },
  { url: `${OWN_SITE}blog`, status: blog },
  // a page that answered 404, which no page check can judge
  { url: `${OWN_SITE}gone`, status: 'error' as const, reason: 'the page answered 404' },
];
const OWN_SCAN: ScannerRun = {
  scanner: 'rollcall',
  available: true,
  scope: 'page-list',
  scopeCount: 4,
  headline: null,
  checks: [
    checkResult('rollcall', 'document-title', 'pass', onPages('pass', 'pass', 'pass'), 'The title is "Home".'),
    checkResult('rollcall', 'image-alt-text', 'fail', onPages('pass', 'fail', 'fail'), '2 of 5 images have no alt attribute.'),
    checkResult('rollcall', 'llms-txt-structure', 'warn', [], 'llms.txt has no summary under its title.'),
    checkResult('rollcall', 'robots-txt', 'error', [], 'no answer within 20 seconds'),
  ],
  raw: {},
};
export const OWN: OwnRun = {
  run: ['document-title', 'image-alt-text', 'llms-txt-structure', 'robots-txt'],
  profiles: ['content', 'ecommerce'],
  leftOut: 12,
  pages: 4,
  excluded: [{ rule: 'sitemap', reason: 'The build adds the sitemap when it deploys.' }],
  notChecked: [
    { rule: 'content-dates', why: 'no-check' },
    { rule: 'https', why: 'public' },
    { rule: 'keyboard-access', why: 'browser' },
    { rule: 'ai-citations', why: 'hosted' },
    { rule: 'agent-checkout', why: 'no-check' },
  ],
  unusedExclusions: ['mcp-server-card'],
};

function ownScan(...others: ScannerRun[]): Report {
  return consolidate({
    catalog: loadCatalog(),
    runs: [...others, OWN_SCAN],
    urls: [OWN_SITE],
    tool: { name: 'agentic-rollcall', version: '0.0.0' },
    now: new Date('2026-12-30T00:00:00Z'),
    own: OWN,
  });
}

export const ownReport: Report = ownScan();

const afdocsCheck = (rule: string): string =>
  loadCatalog().rules.find(({ id }) => id === rule)!.checks.afdocs![0]!;
// the same with afdocs beside it, which judges a rule that the own scanner did not
export const mixedReport: Report = ownScan({
  scanner: 'afdocs',
  available: true,
  scope: 'page-list',
  scopeCount: 2,
  headline: { kind: 'score', score: 91, grade: 'A' },
  checks: [
    checkResult('afdocs', afdocsCheck('llms-txt-structure'), 'pass'),
    checkResult('afdocs', afdocsCheck('llms-txt-links-resolve'), 'pass'),
  ],
  raw: {},
});

const finding = (rule: string | null, message: string, level: string | null, count: number) =>
  ({ id: message.toLowerCase(), message, level, count, countField: 'crawled', rule });
const RULE_IDS = {
  failing: 'image-alt-text', warning: 'llms-txt-structure', passing: 'document-title',
  excluded: 'sitemap', notChecked: 'ai-citations', outside: 'api-catalog',
};
// ownReport with an add-on's findings: one for each state a rule can have,
// and one that no rule maps. The rules are set by hand, not by the catalog.
export const addonReport: Report = {
  ...ownReport,
  addons: [{
    addon: 'ahrefs', available: true, reason: null, asOf: "as of Ahrefs' last crawl", note: null,
    findings: [
      finding(RULE_IDS.failing, 'Images without a text', 'Error', 12),
      finding(RULE_IDS.warning, 'Index file is incomplete', 'Warning', 1),
      finding(RULE_IDS.passing, 'Titles are too long', null, 3),
      finding(RULE_IDS.excluded, 'Sitemap is missing', 'Notice', 1),
      finding(RULE_IDS.notChecked, 'Page is not cited', 'Warning', 14),
      finding(RULE_IDS.outside, 'API is not described', 'Notice', 2),
      finding(null, '<img src=x> | [a](javascript:x) ##[error]', 'Error', 5),
    ],
  }],
};
