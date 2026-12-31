// The own scanner: chooses the pages and the rules, then runs the check of
// each rule. Its check ids are the rule ids.
import { setImmediate as nextTurn } from 'node:timers/promises';
import { parseHtml, reasonOf, unfollowedOf, type Check, type Finding, type Page, type SiteContext } from '../own/check.ts';
import { createFetcher, type Fetched, type Fetcher } from '../own/fetcher.ts';
import { findingFrom } from '../own/files.ts';
import { allowedFor } from '../own/local.ts';
import { selectPages } from '../own/pages.ts';
import { selectRules, type Selection } from '../own/select.ts';
import type {
  Adapter, Catalog, CheckResult, Deps, HeldPages, PageStatus, ScanInput, ScannerRun,
} from '../types.ts';
import { isProblem, RANK } from './shared.ts';

// Pages in work at the same time. Each holds a tree many times the size of
// its HTML, so a run must not keep more of them than this.
const PAGES_AT_ONCE = 4;

// what a run keeps as `raw`
export interface RollcallRaw {
  pages: string[];                                         // the URLs chosen
  dropped: number;                                         // pages past max-pages, not scanned
  held?: HeldPages;                                        // pages of the sitemap that were not asked
  unjudged?: { url: string; reason: string };              // the first page, only when none could be judged
  selection: Omit<Selection, 'run'> & { run: string[] };   // rule ids
}

type PageCheck = Extract<Check, { judges: 'page' }>;
type SiteCheck = Extract<Check, { judges: 'site' }>;
// A page for the page checks to judge, or what each of them answers instead.
// `response` is there when a check may judge it although it is no page.
type Read = { page: Page } | { finding: Finding; response?: Fetched };
// what the page checks found on a page, by rule, or why there was no page to judge; its tree is not kept
interface Judged { url: string; findings: Map<string, Finding>; unread: string | null }

async function attempt(work: () => Promise<Finding>): Promise<Finding> {
  try {
    return await findingFrom(work);
  } catch (error) {
    return { status: 'error', message: reasonOf(error) };
  }
}

// why a response is not a page to judge, or null when it is one
function unjudged(response: Fetched, site: string): Finding | null {
  const unfollowed = unfollowedOf(response);
  if (unfollowed !== null) return { status: 'skip', message: unfollowed };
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
    if (finding !== null) {
      // a server that was too busy or failed says nothing about the page
      const answered = response.status !== 429 && response.status < 500;
      return { finding, ...(answered && { response }) };
    }
    return { page: { url, response, html: parseHtml(response.body) } };
  } catch (error) {
    return { finding: { status: 'error', message: reasonOf(error) } };
  }
}

// what one check finds on what was read
async function findingOf(check: PageCheck, read: Read, context: SiteContext): Promise<Finding> {
  if ('page' in read) return check.run(read.page, context);
  if (read.response === undefined) return read.finding;
  return await check.judgeUnread?.(read.response, context) ?? read.finding;
}

async function judgePage(url: string, checks: PageCheck[], context: SiteContext): Promise<Judged> {
  const read = await readPage(url, context.site, context.fetcher);
  const findings = new Map<string, Finding>();
  for (const check of checks) {
    findings.set(check.rule, await attempt(() => findingOf(check, read, context)));
  }
  return { url, findings, unread: 'page' in read ? null : read.finding.message };
}

// Judges a few pages at a time, and gives what was found in the order of the
// pages. Reading a page keeps the thread busy, so after each one the answers
// that arrived meanwhile get their turn: a site check would time out without.
async function judgePages(checks: PageCheck[], context: SiteContext): Promise<Judged[]> {
  const judged: Judged[] = [];
  const left = context.pages.entries();   // shared, so each page is taken once
  const work = async (): Promise<void> => {
    for (const [index, url] of left) {
      judged[index] = await judgePage(url, checks, context);
      await nextTurn();
    }
  };
  await Promise.all(Array.from({ length: PAGES_AT_ONCE }, work));
  return judged;
}

const result = (check: Check, finding: Finding, pages: PageStatus[]): CheckResult => ({
  scanner: 'rollcall', checkId: check.rule, ...finding, link: null, pages,
});

async function siteResult(check: SiteCheck, context: SiteContext): Promise<CheckResult> {
  return result(check, await attempt(() => check.run(context)), []);
}

function pageResult(check: PageCheck, all: Judged[]): CheckResult {
  const judged = all.map(({ url, findings }) => ({ url, ...findings.get(check.rule)! }));
  // the first of the pages with the worst status speaks for the check
  const { status, message } = judged.reduce((worst, next) => (RANK[next.status] > RANK[worst.status] ? next : worst));
  // each of them, so that a pin on one does not hide another
  const messages = [...new Set(judged.filter((page) => isProblem(page.status)).map((page) => page.message))];
  return {
    ...result(check, { status, message }, judged.map((page) => ({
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
  const fetcher = createFetcher(deps, version, allowedFor(own));
  const { pages, dropped, held } = await selectPages(own, fetcher).catch((error: unknown) => {
    throw new Error(reasonOf(error), { cause: error });
  });
  const selection = selectRules(catalog, own, (id) => checks.has(id));
  const chosen = selection.run.map((rule) => checks.get(rule.id)!);
  const context: SiteContext = {
    site: own.site, fetcher, pages, dns: own.dns, lookup: deps.lookup, version,
    rules: new Set(chosen.map((check) => check.rule)),
  };
  const pageChecks = chosen.filter((check) => check.judges === 'page');
  const [siteResults, judged] = await Promise.all([
    Promise.all(chosen.filter((check) => check.judges === 'site').map((check) => siteResult(check, context))),
    pageChecks.length === 0 ? [] : judgePages(pageChecks, context),
  ]);
  const [first] = judged;
  const unjudged = first !== undefined && judged.every(({ unread }) => unread !== null)
    ? { url: first.url, reason: first.unread! } : null;
  const results = new Map(
    [...siteResults, ...pageChecks.map((check) => pageResult(check, judged))].map((each) => [each.checkId, each]),
  );
  return {
    scanner: 'rollcall',
    available: true,
    scope: 'page-list',
    scopeCount: pages.length,
    headline: null,
    checks: chosen.map((check) => results.get(check.rule)!),
    // rule ids only: the catalog says the rest, and report.json stays small
    raw: {
      pages, dropped, ...(held !== undefined && { held }), ...(unjudged !== null && { unjudged }),
      selection: { ...selection, run: selection.run.map((rule) => rule.id) },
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
