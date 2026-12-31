// The config file that the monthly canary gives the own scanner: with it, a run
// sends the scanned site no POST, no question and no search, and asks no
// operation of its API.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rollcallAdapter } from '../src/adapters/rollcall.ts';
import { loadCatalog } from '../src/catalog.ts';
import { parseOwnConfig, type Exclusion } from '../src/own/config.ts';
import { CHECKS } from '../src/rules/index.ts';
import type { Deps } from '../src/types.ts';

const PATH = '.github/agentic-rollcall-canary.yml';
const SITE = 'https://a.test/';
const config = parseOwnConfig(PATH, readFileSync(PATH, 'utf8'), loadCatalog());

const json = (value: unknown): [string, string] => ['application/json', JSON.stringify(value)];
// a site with an API that has a free and a paid operation, and an MCP server
const FILES = new Map<string, [string, string]>([
  [SITE, ['text/html', '<title>T</title><a href="/openapi.json">API</a>']],
  [`${SITE}openapi.json`, json({
    openapi: '3.1.0',
    servers: [{ url: '/' }],
    paths: {
      '/items': { get: { responses: { 200: { description: 'ok' } } } },
      '/reports': { get: {
        'x-payment-info': { protocols: ['x402', 'mpp'], price: { mode: 'fixed', amount: '1', currency: 'USD' } },
        responses: { 200: { description: 'ok' }, 402: { description: 'pay' } },
      } },
    },
  })],
  [`${SITE}.well-known/mcp/server-card.json`, json({ name: 'a', remotes: [{ type: 'streamable-http', url: `${SITE}mcp` }] })],
]);

async function requests(exclude: Exclusion[]): Promise<string[]> {
  const sent: string[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    sent.push(`${init.method ?? 'GET'} ${url}`);
    const [type, body] = FILES.get(url) ?? ['text/plain', ''];
    return new Response(body, { status: FILES.has(url) ? 200 : 404, headers: { 'content-type': type } });
  }) as typeof globalThis.fetch;
  const deps: Deps = { fetch, sleep: async () => {}, log: () => {}, startTimer: () => () => {}, lookup: async () => [], idle: () => 0, resolve: async () => ['93.184.216.34'] };
  const run = await rollcallAdapter(CHECKS, loadCatalog(), '1.0.0').run({
    urls: [SITE],
    afdocsConfig: null,
    own: {
      site: SITE, profiles: 'all', dns: ['a.test'], exclude, addons: {}, maxPages: 10, local: false,
      pages: { list: [], sitemap: null },
    },
  }, deps);
  expect(run.available).toBe(true);
  return sent;
}

// an operation that the document names
const ofTheApi = (line: string): boolean => /\/(items|reports)$/.test(line);
const asks = (line: string): boolean => /\/ask\?|\/search\?/.test(line);

describe('the config of the catalog canary', () => {
  it('leaves out the rules whose checks send such requests, and nothing else', () => {
    expect(config.exclude.map(({ rule }) => rule)).toEqual([
      'mcp-server-responds', 'openapi-works', 'api-errors', 'api-rate-limits', 'cors-policy', 'x402', 'mpp',
      'agent-checkout', 'nlweb-ask', 'agent-search',
    ]);
    expect(config).toMatchObject({ site: null, profiles: null, dns: null, pages: null, maxPages: null });
  });

  it('keeps the scan from sending a POST, a question or a search, and from asking an operation of the API', async () => {
    const open = await requests([]);
    expect(open.filter((line) => line.startsWith('POST '))).not.toEqual([]);
    expect(open.filter(ofTheApi)).not.toEqual([]);
    expect(open.filter(asks)).toHaveLength(2);

    const kept = await requests(config.exclude);
    expect(kept.filter((line) => !line.startsWith('GET '))).toEqual([]);
    expect(kept.filter(ofTheApi)).toEqual([]);
    expect(kept.filter(asks)).toEqual([]);
  });
});
