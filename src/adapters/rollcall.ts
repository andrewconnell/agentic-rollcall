// The own scanner: chooses the pages and the rules, then runs the check of
// each rule. Its check ids are the rule ids.
import { parseHtml, reasonOf, type Check, type Finding, type Page, type SiteContext } from '../own/check.ts';
import { createFetcher, type Fetched, type Fetcher } from '../own/fetcher.ts';
import { selectPages } from '../own/pages.ts';
import { selectRules, type Selection } from '../own/select.ts';
import type {
  Adapter, Catalog, CheckResult, Deps, PageStatus, ScanInput, ScannerRun,
} from '../types.ts';
import { isProblem, RANK } from './shared.ts';

// what a run keeps as `raw`
export interface RollcallRaw {
  pages: string[];                                         // the URLs chosen
  dropped: number;                                         // pages past max-pages, not scanned
  selection: Omit<Selection, 'run'> & { run: string[] };   // rule ids
}

// a page for the page checks to judge, or what each of them answers instead
type Read = { url: string } & ({ page: Page } | { finding: Finding });

async function attempt(work: () => Promise<Finding>): Promise<Finding> {
  try {
    return await work();
  } catch (error) {
    return { status: 'error', message: reasonOf(error) };
  }
}

// why a response is not a page to judge, or null when it is one
function unjudged(response: Fetched, site: string): Finding | null {
  const { origin } = new URL(response.finalUrl);
  if (origin !== new URL(site).origin) return { status: 'skip', message: `redirects to ${origin}` };
  // an error page is not the page that was asked for
  if (response.status >= 400) return { status: 'error', message: `the page answered ${response.status}` };
  const type = response.headers.get('content-type')?.split(';')[0]!.trim().toLowerCase();
  if (type !== 'text/html') {
    return { status: 'skip', message: `not an HTML page (${type ?? 'no content type'})` };
  }
  return response.truncated ? { status: 'error', message: 'the page is larger than 5 MB' } : null;
}

async function readPage(url: string, site: string, fetcher: Fetcher): Promise<Read> {
  try {
    const response = await fetcher.get(url);
    const finding = unjudged(response, site);
    if (finding !== null) return { url, finding };
    return { url, page: { url, response, html: parseHtml(response.body) } };
  } catch (error) {
    return { url, finding: { status: 'error', message: reasonOf(error) } };
  }
}

async function runCheck(check: Check, read: Read[], context: SiteContext): Promise<CheckResult> {
  const result = (finding: Finding, pages: PageStatus[]): CheckResult => ({
    scanner: 'rollcall', checkId: check.rule, ...finding, link: null, pages,
  });
  if (check.judges === 'site') return result(await attempt(() => check.run(context)), []);

  const judged = await Promise.all(read.map(async (entry) => ({
    url: entry.url,
    ...('page' in entry ? await attempt(() => check.run(entry.page, context)) : entry.finding),
  })));
  // the first of the pages with the worst status speaks for the check
  const { status, message } = judged.reduce((worst, next) => (RANK[next.status] > RANK[worst.status] ? next : worst));
  // each of them, so that a pin on one does not hide another
  const messages = [...new Set(judged.filter((page) => isProblem(page.status)).map((page) => page.message))];
  return {
    ...result({ status, message }, judged.map((page) => ({
      url: page.url, status: page.status, ...(page.status === 'error' && { reason: page.message }),
    }))),
    ...(messages.length > 0 && { messages }),
  };
}

async function run(
  checks: ReadonlyMap<string, Check>, catalog: Catalog, version: string, input: ScanInput, deps: Deps,
): Promise<ScannerRun> {
  const { own } = input;
  if (own === null) throw new Error('the own scanner was run without its options');
  const fetcher = createFetcher(deps, version);
  const { pages, dropped } = await selectPages(own, fetcher).catch((error: unknown) => {
    throw new Error(reasonOf(error), { cause: error });
  });
  const selection = selectRules(catalog, own, (id) => checks.has(id));
  const chosen = selection.run.map((rule) => checks.get(rule.id)!);
  const read = chosen.some((check) => check.judges === 'page')
    ? await Promise.all(pages.map((url) => readPage(url, own.site, fetcher)))
    : [];
  const context: SiteContext = { site: own.site, fetcher, pages };
  return {
    scanner: 'rollcall',
    available: true,
    scope: 'page-list',
    scopeCount: pages.length,
    headline: null,
    checks: await Promise.all(chosen.map((check) => runCheck(check, read, context))),
    // rule ids only: the catalog says the rest, and report.json stays small
    raw: {
      pages, dropped, selection: { ...selection, run: selection.run.map((rule) => rule.id) },
    } satisfies RollcallRaw,
  };
}

export function rollcallAdapter(
  checks: ReadonlyMap<string, Check>, catalog: Catalog, version: string,
): Adapter {
  return {
    id: 'rollcall',
    sendsUrlsTo: null,
    run: (input, deps) => run(checks, catalog, version, input, deps),
    detail: () => [],
  };
}
