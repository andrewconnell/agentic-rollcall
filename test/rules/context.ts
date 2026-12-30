// A SiteContext over canned responses, and a way to run one check on it.
import { parseHtml, type Finding, type SiteContext } from '../../src/own/check.ts';
import { createFetcher } from '../../src/own/fetcher.ts';
import { CHECKS } from '../../src/rules/index.ts';
import type { Deps } from '../../src/types.ts';

export const SITE = 'https://a.test/';

export interface Answer {
  body?: string; type?: string; status?: number; to?: string; headers?: Record<string, string>;
}
type Canned = Answer | Error | ((agent: string) => Answer | Error);

export const MB = 1024 * 1024;
export const HUGE: Answer = { body: 'x'.repeat(5 * MB + 1), type: 'text/plain' };

// `files` is keyed by path or by whole URL; any other URL answers 404
export function context(files: Record<string, Canned>): { ctx: SiteContext; asked: string[] } {
  const asked: string[] = [];
  const answers = new Map(Object.entries(files).map(([key, value]) => [new URL(key, SITE).href, value]));
  const fetch = (async (url: string, init: RequestInit) => {
    asked.push(url);
    const canned = answers.get(url) ?? { status: 404 };
    const answer = typeof canned === 'function' ? canned(new Headers(init.headers).get('user-agent')!) : canned;
    if (answer instanceof Error) throw answer;
    if (answer.to !== undefined) return new Response(null, { status: 302, headers: { location: answer.to } });
    return new Response(answer.body ?? '', {
      status: answer.status ?? 200, headers: { 'content-type': answer.type ?? 'text/plain', ...answer.headers },
    });
  }) as typeof globalThis.fetch;
  const deps: Deps = { fetch, sleep: async () => {}, log: () => {}, startTimer: () => () => {} };
  return { asked, ctx: { site: SITE, fetcher: createFetcher(deps, '1.0.0'), pages: [SITE] } };
}

export function judge(id: string, files: Record<string, Canned>, site = SITE): Promise<Finding> {
  const check = CHECKS.get(id);
  if (check?.judges !== 'site') throw new Error(`no site check ${id}`);
  return check.run({ ...context(files).ctx, site });
}

// runs a page check on `html`, served from SITE with `headers`
export function judgePage(id: string, html: string, headers: Record<string, string> = {}): Promise<Finding> {
  const check = CHECKS.get(id);
  if (check?.judges !== 'page') throw new Error(`no page check ${id}`);
  const response = {
    url: SITE, finalUrl: SITE, status: 200, headers: new Headers(headers), body: html, truncated: false,
    redirects: [],
  };
  return check.run({ url: SITE, response, html: parseHtml(html) }, context({}).ctx);
}
