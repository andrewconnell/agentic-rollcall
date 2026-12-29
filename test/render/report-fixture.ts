// The three recorded scans, run through the real adapters with the network
// stubbed, then consolidated with the bundled catalog. A test file that
// builds the report must mock `computeScore`, as report-fixture.test.ts does.
import { readFileSync } from 'node:fs';
import { createAfdocs } from '../../src/adapters/afdocs.ts';
import { isagentready } from '../../src/adapters/isagentready.ts';
import { isitagentready } from '../../src/adapters/isitagentready.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { consolidate } from '../../src/consolidate.ts';
import type { Adapter, Deps, Report, ScannerId, ScannerRun } from '../../src/types.ts';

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
  };
}

export async function recordedRuns(): Promise<{
  urls: string[];
  runs: ScannerRun[];
  detail: Partial<Record<ScannerId, string>>;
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
  const input = { urls, afdocsConfig: null };

  const scans: Array<[Adapter, Deps]> = [
    [isitagentready, deps(home, article)],
    [isagentready, deps(started, completed)],
    [createAfdocs(async () => afdocs.report), deps()],
  ];
  const runs = await Promise.all(scans.map(([adapter, stubs]) => adapter.run(input, stubs)));

  const detail = Object.fromEntries(scans.map(([adapter], index) => {
    const run = runs[index]!;
    return [adapter.id, run.available ? adapter.renderDetail(run.raw, urls[0]!) : ''];
  }));
  return { urls, runs, detail };
}

export async function buildReport(): Promise<{
  report: Report;
  detail: Partial<Record<ScannerId, string>>;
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
