// The README says which rules to exclude to stop a kind of request. Each row
// of that table is tried here on a site that gets every kind.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rollcallAdapter } from '../src/adapters/rollcall.ts';
import { loadCatalog } from '../src/catalog.ts';
import { CHECKS } from '../src/rules/index.ts';
import type { Deps } from '../src/types.ts';

const SITE = 'https://a.test/';
const json = (value: unknown): [string, string] => ['application/json', JSON.stringify(value)];
const answers = { 200: { description: 'ok' } };
const FILES = new Map<string, [string, string]>([
  [SITE, ['text/html', '<title>T</title><link rel="ai-catalog" href="https://files.b.test/ai-catalog.json"><a href="/mcp">MCP</a>'
    + '<a href="https://links.b.test/pricing">Pricing</a><a href="https://docs.a.test/">Docs</a>']],
  // what it names is asked for, and not there
  ['https://files.b.test/ai-catalog.json', json({
    specVersion: '1.0',
    entries: ['mcp-server-card+json', 'a2a-agent-card+json', 'openapi+json']
      .map((type) => ({ identifier: type, type: `application/${type}`, url: `https://files.b.test/${type.replace('+', '.')}` })),
  })],
  [`${SITE}robots.txt`, ['text/plain', 'Sitemap: https://links.b.test/sitemap.xml']],
  [`${SITE}llms.txt`, ['text/plain', '# T\n\n[A](https://links.b.test/a)']],
  [`${SITE}.well-known/agent-skills/index.json`, json({ skills: [{ name: 'a', description: 'd', type: 'skill-md', url: 'https://links.b.test/a/SKILL.md' }] })],
  [`${SITE}openapi.json`, json({
    openapi: '3.1.0',
    servers: [{ url: '/api' }],
    paths: {
      '/items': { get: { responses: answers } },
      '/reports': { get: { responses: { ...answers, 402: { description: 'pay' } } } },
    },
  })],
]);

interface Sent { method: string; url: string; agent: string; all: string }

async function run(rules: string[]): Promise<{ sent: Sent[]; lookups: number }> {
  const sent: Sent[] = [];
  let lookups = 0;
  let idle = 0;
  const fetch = (async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    const method = init.method ?? 'GET';
    // a crawler is answered slowly, so its pages are timed again
    if (headers.get('user-agent')!.includes('GPTBot')) idle += 2_000;
    sent.push({ method, url, agent: headers.get('user-agent')!, all: JSON.stringify([method, url, [...headers], init.body]) });
    const [type, body] = FILES.get(url) ?? ['text/plain', ''];
    // as an MCP server answers a GET
    const none = url === `${SITE}mcp` ? 405 : 404;
    return new Response(body, { status: FILES.has(url) ? 200 : none, headers: { 'content-type': type } });
  }) as typeof globalThis.fetch;
  const deps: Deps = {
    fetch, sleep: async () => {}, log: () => {}, startTimer: () => () => {}, idle: () => idle,
    resolve: async () => ['93.184.216.34'],
    lookup: async () => {
      lookups += 1;
      return [];
    },
  };
  await rollcallAdapter(CHECKS, loadCatalog(), '1.0.0').run({
    urls: [SITE],
    afdocsConfig: null,
    own: {
      site: SITE, profiles: 'all', dns: ['a.test'], exclude: rules.map((rule) => ({ rule, reason: 'a test' })),
      addons: {}, maxPages: 10, local: false, pages: { list: [], sitemap: null },
    },
  }, deps);
  return { sent, lookups };
}

const at = (pattern: RegExp) => ({ sent }: { sent: Sent[] }): number => sent.filter(({ url }) => pattern.test(url)).length;

// by the first words of the row, how many requests of its kind a run made
const KINDS: Record<string, (made: Awaited<ReturnType<typeof run>>) => number> = {
  'Every `POST`': ({ sent }) => sent.filter(({ method }) => method === 'POST').length,
  'The exchange with MCP servers': at(/\/mcp$/),
  'Every request to your API': at(/\/api\//),
  'Every request for an operation that your API describes as paid': at(/\/api\/reports$/),
  'OAuth metadata': at(/\/\.well-known\/(oauth-|openid-)/),
  'Files for agents on other hosts': at(/^https:\/\/files\.b\.test\//),
  'Links, sitemaps and skills on other hosts': at(/^https:\/\/(links\.b|docs\.a)\.test\//),
  'The question to `/ask`': at(/\/ask\?/),
  'The search': at(/\/\.well-known\/search\?/),
  'Every request as `GPTBot`': ({ sent }) => sent.filter(({ agent }) => agent.includes('GPTBot')).length,
  'Repeated requests': ({ sent }) => sent.length - new Set(sent.map(({ all }) => all)).size,
  'DNS questions about agents': ({ lookups }) => lookups,
};

const section = readFileSync('README.md', 'utf8').split('#### Stop a kind of request\n')[1]!.split('\n#')[0]!;
const rows = section.split('\n').filter((line) => line.startsWith('| ')).slice(2)
  .map((line) => line.split('|').map((cell) => cell.trim())).map(([, kind, rules]) => ({
    kind: kind!, rules: [...rules!.matchAll(/`([^`]+)`/g)].map(([, rule]) => rule!),
  }));

describe('the README on how to stop a kind of request', () => {
  it('has a row for each kind', () => {
    expect(rows.map(({ kind }) => Object.keys(KINDS).find((start) => kind.startsWith(start)))).toEqual(Object.keys(KINDS));
  });

  it.each(rows)('is right on: $kind', async ({ kind, rules }) => {
    const count = Object.entries(KINDS).find(([start]) => kind.startsWith(start))![1];
    expect(count(await run([]))).toBeGreaterThan(0);
    expect(count(await run(rules))).toBe(0);
    // and names no rule that has no part in it
    for (const rule of rules) expect(count(await run(rules.filter((each) => each !== rule))), rule).toBeGreaterThan(0);
  });
});
