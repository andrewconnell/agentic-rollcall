// A SiteContext over canned responses, and a way to run one check on it.
import { parseHtml, type Finding, type SiteContext } from '../../src/own/check.ts';
import { createFetcher, type Fetched } from '../../src/own/fetcher.ts';
import { findingFrom } from '../../src/own/files.ts';
import { isPrivateHost } from '../../src/own/local.ts';
import { CHECKS } from '../../src/rules/index.ts';
import type { Deps, DnsRecord } from '../../src/types.ts';

export const SITE = 'https://a.test/';

export interface Answer {
  body?: string; type?: string; status?: number; to?: string; headers?: Record<string, string>;
  open?: true;                     // the body does not end after `body`
  wait?: number;                   // the idle clock moves on by this when the request is made
}
export interface Asked { method: string; body: string }
// one request as it was sent; `body` is null for none
export interface Sent { url: string; method: string; headers: Record<string, string>; body: unknown }
export type Canned = Answer | Error | ((agent: string, headers: Headers, request: Asked) => Answer | Error);
// `dns` is keyed by type and name, such as 'SVCB _agents.a.test'; any other lookup finds nothing.
// `rest` answers every address that `files` does not name. `expires` ends the time limit of each
// request after some milliseconds; without it, no limit is reached
export interface World {
  dns?: Record<string, DnsRecord[] | Error>; hosts?: string[]; site?: string; rest?: Canned; expires?: true;
  // The addresses of a host, by its name; any other has a public one. [] is a name that does not resolve
  addresses?: Record<string, string[]>;
  without?: string[];              // the rules that the run leaves out; it has all others
}

export const MB = 1024 * 1024;
export const HUGE: Answer = { body: 'x'.repeat(5 * MB + 1), type: 'text/plain' };

function openBody(text: string): ReadableStream<Uint8Array> {
  return new ReadableStream({ start: (controller) => controller.enqueue(new TextEncoder().encode(text)) });
}

const soon: Deps['startTimer'] = (_, expire) => {
  const timer = setTimeout(expire, 20);
  return () => clearTimeout(timer);
};

// `files` is keyed by path or by whole URL; any other URL answers 404
export function context(
  files: Record<string, Canned>, pages: string[] = [SITE],
  { dns = {}, hosts = ['a.test'], site = SITE, rest = { status: 404 }, expires, addresses = {}, without = [] }: World = {},
): { ctx: SiteContext; asked: string[]; sent: Sent[] } {
  const asked: string[] = [];
  const sent: Sent[] = [];
  let idle = 0;
  const answers = new Map(Object.entries(files).map(([key, value]) => [new URL(key, SITE).href, value]));
  const fetch = (async (url: string, init: RequestInit) => {
    asked.push(url);
    const canned = answers.get(url) ?? rest;
    const headers = new Headers(init.headers);
    sent.push({ url, method: init.method ?? 'GET', headers: Object.fromEntries(headers), body: init.body ?? null });
    const answer = typeof canned === 'function' ? canned(headers.get('user-agent')!, headers, {
      method: init.method ?? 'GET', body: String(init.body ?? ''),
    }) : canned;
    if (answer instanceof Error) throw answer;
    idle += answer.wait ?? 0;
    if (answer.to !== undefined) return new Response(null, { status: 302, headers: { location: answer.to } });
    return new Response(answer.open ? openBody(answer.body ?? '') : answer.body ?? '', {
      status: answer.status ?? 200, headers: { 'content-type': answer.type ?? 'text/plain', ...answer.headers },
    });
  }) as typeof globalThis.fetch;
  const lookup: Deps['lookup'] = async (name, type) => {
    const records = dns[`${type} ${name}`] ?? [];
    if (records instanceof Error) throw records;
    return records;
  };
  const resolve: Deps['resolve'] = async (host) => {
    const found = addresses[host] ?? ['93.184.216.34'];
    if (found.length === 0) throw new Error('ENOTFOUND');
    return found;
  };
  const deps: Deps = { fetch, sleep: async () => {}, log: () => {}, startTimer: expires ? soon : () => () => {}, lookup, idle: () => idle, resolve };
  const version = '1.0.0';
  const rules = new Set([...CHECKS.keys()].filter((rule) => !without.includes(rule)));
  // as the adapter makes it: a public site is guarded, a local one is not
  const { host, hostname } = new URL(site);
  const fetcher = createFetcher(deps, version, { local: isPrivateHost(hostname), trusted: [host], site: hostname });
  return { asked, sent, ctx: { site, fetcher, pages, dns: hosts, lookup, version, rules } };
}

export function judge(
  id: string, files: Record<string, Canned>, site = SITE, pages: string[] = [SITE], world: World = {},
): Promise<Finding> {
  const check = CHECKS.get(id);
  if (check?.judges !== 'site') throw new Error(`no site check ${id}`);
  // as the adapter runs it
  return findingFrom(() => check.run(context(files, pages, { ...world, site }).ctx));
}

// a response of 200 from `url`, or SITE, with what `over` changes
function fetched(over: Partial<Fetched>): Fetched {
  const { url = SITE, body = '' } = over;
  return {
    url, finalUrl: url, status: 200, headers: new Headers(), body, bytes: Buffer.byteLength(body),
    truncated: false, redirects: [], waited: 0, ...over,
  };
}

// Runs a page check on `html`, served from `url` with `headers`. `files` is what the check can
// fetch, `response` changes the page's response, and `pages` are those of the run.
export function judgePage(
  id: string, html: string, headers: Record<string, string> = {},
  { files = {}, response = {}, url = SITE, pages = [url] }: {
    files?: Record<string, Canned>; response?: Partial<Fetched>; pages?: string[]; url?: string;
  } = {},
): Promise<Finding> {
  const check = CHECKS.get(id);
  if (check?.judges !== 'page') throw new Error(`no page check ${id}`);
  const page = {
    url, response: fetched({ url, headers: new Headers(headers), body: html, ...response }), html: parseHtml(html),
  };
  return findingFrom(() => check.run(page, context(files, pages).ctx));
}

// asks a page check about a response that is no readable page
export async function judgeUnread(
  id: string, response: Partial<Fetched>, files: Record<string, Canned> = {},
): Promise<Finding | null> {
  const check = CHECKS.get(id);
  if (check?.judges !== 'page' || check.judgeUnread === undefined) throw new Error(`${id} judges no unread page`);
  const answer = fetched(response);
  return check.judgeUnread(answer, context(files, [answer.url]).ctx);
}
