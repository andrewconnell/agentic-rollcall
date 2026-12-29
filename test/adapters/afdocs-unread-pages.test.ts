// Runs the real afdocs checks, with the network stubbed, on a page that
// answers and one that does not. Whether a page that could not be fetched
// counts is afdocs' choice per check, and this holds the adapter to it.
import { getAllChecks, runChecks, type ReportResult, type ScoreResult } from 'afdocs';
import { describe, expect, it, vi } from 'vitest';
import { toChecks } from '../../src/adapters/afdocs.ts';

const GOOD = 'https://a.test/good';
const DOWN = 'https://a.test/down';
const HTML = '<!doctype html><html><head><title>T</title></head><body><main><h1>Title</h1><p>Some text about it.</p></main></body></html>';
const MARKDOWN = '# Title\n\nSome text about it. See [good](https://a.test/good).\n';

// `down` says which requests get no answer; what is not a page is a 404
function site(down: (url: string, accept: string) => boolean): typeof fetch {
  return async (input, init) => {
    const url = String(input);
    const accept = new Headers(init?.headers).get('accept') ?? '';
    if (down(url, accept)) throw new Error('no answer');
    if (![GOOD, DOWN].some((page) => url === page || url === `${page}.md`)) {
      return new Response('not found', { status: 404 });
    }
    const markdown = url.endsWith('.md') || accept.includes('text/markdown');
    return new Response(markdown ? MARKDOWN : HTML, {
      headers: { 'Content-Type': markdown ? 'text/markdown' : 'text/html' },
    });
  };
}

async function scan(pages: string[], down: Parameters<typeof site>[0]): Promise<ReportResult> {
  vi.stubGlobal('fetch', site(down));
  try {
    return await runChecks('https://a.test', {
      curatedPages: pages, samplingStrategy: 'curated', requestDelay: 0,
    });
  } finally {
    vi.unstubAllGlobals();
  }
}

// the check's own words, without the note about pages it could not fetch
function verdict(report: ReportResult, id: string): string {
  const { status, message } = report.results.find((result) => result.id === id)!;
  return `${status}: ${message.replace(/; \d+ (failed to fetch|had no markdown version)/, '')}`;
}

function hasUnread(report: ReportResult, id: string): boolean {
  const details = report.results.find((result) => result.id === id)?.details ?? {};
  return Object.values(details).filter(Array.isArray).flat()
    .some((page) => page?.url === DOWN && page.error);
}

const SCENARIOS: Array<Parameters<typeof site>[0]> = [
  (url) => url.startsWith(DOWN),
  // its markdown answers, so the checks that compare the two get to it
  (url, accept) => url === DOWN && !accept.includes('text/markdown'),
];

describe('a page that afdocs could not fetch', () => {
  it('is named by the checks that count it, and by no other', async () => {
    const counts = new Map<string, boolean>();
    for (const down of SCENARIOS) {
      const alone = await scan([GOOD], down);
      const both = await scan([GOOD, DOWN], down);
      const results = new Map(toChecks(both, {} as ScoreResult).map((check) => [check.checkId, check]));
      for (const { id } of getAllChecks().filter((check) => hasUnread(both, check.id))) {
        const counted = verdict(both, id) !== verdict(alone, id);
        const named = results.get(id)!.pages.some((page) => page.url === DOWN);
        expect(named, id).toBe(counted);
        counts.set(id, counted);
      }
    }

    // every check that can hold such a page, and what afdocs does with it
    expect(Object.fromEntries(counts)).toEqual({
      'auth-gate-detection': false,
      'cache-header-hygiene': false,
      'content-negotiation': true,
      'content-start-position': false,
      'embedded-data-serialization': false,
      'http-status-codes': false,
      'llms-txt-directive-html': false,
      'llms-txt-directive-md': false,
      'markdown-content-parity': false,
      'markdown-url-support': true,
      'page-size-html': false,
      'page-size-transfer': false,
      'redirect-behavior': false,
      'rendering-strategy': false,
      'tabbed-content-serialization': false,
    });
  });
});
