// Ordinary apps: the home page answers, and every address that the site does
// not have leads to a sign-in. The files are absent, so the rules judge that.
// Through the real adapter, with every rule.
import { describe, expect, it } from 'vitest';
import { rollcallAdapter } from '../../src/adapters/rollcall.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { CHECKS } from '../../src/rules/index.ts';
import type { Deps } from '../../src/types.ts';
import { SITE } from './context.ts';
import { POPPY } from './mcp.ts';

interface Page { status?: number; type?: string; body?: string; to?: string }
const page = (body: string): Page => ({ type: 'text/html', body: `<!doctype html><html lang="en"><title>Acme</title><main><h1>Acme</h1>${body}</main></html>` });
const data = (value: unknown): Page => ({ type: 'application/json', body: JSON.stringify(value) });

async function scan(files: Record<string, Page>, elsewhere: (url: string) => Page) {
  const asked: string[] = [];
  const answers = new Map(Object.entries<Page>({ '/': page('<p>Hello</p>'), 'http://a.test/': { to: SITE }, ...files }).map(([path, answer]) => [new URL(path, SITE).href, answer]));
  const fetch = (async (url: string) => {
    asked.push(url);
    const { status, type = 'text/plain', body = '', to } = answers.get(url) ?? elsewhere(url);
    return to === undefined ? new Response(body, { status: status ?? 200, headers: { 'content-type': type } })
      : new Response(null, { status: 302, headers: { location: to } });
  }) as typeof globalThis.fetch;
  const deps: Deps = {
    fetch, sleep: async () => {}, log: () => {}, startTimer: () => () => {}, idle: () => 0, lookup: async () => [], resolve: async () => ['93.184.216.34'],
  };
  const run = await rollcallAdapter(CHECKS, loadCatalog(), '1.0.0').run({
    urls: [SITE], afdocsConfig: null,
    own: { site: SITE, profiles: 'all', dns: [], exclude: [], addons: {}, maxPages: 10, local: false, pages: { list: [], sitemap: null } },
  }, deps);
  if (!run.available) throw new Error(run.reason);
  return { asked, of: Object.fromEntries(run.checks.map(({ checkId, status }) => [checkId, status])) };
}

const ABSENT = Object.fromEntries([
  'robots-txt', 'sitemap', 'llms-txt', 'ai-crawler-rules', 'training-crawler-policy', 'content-signals', 'content-usage', 'shared-training-token',
  'tdmrep', 'ai-txt', 'ai-catalog', 'personal-agent-protocol', 'agent-skills-index', 'agent-search', 'nlweb-ask',
  'missing-pages-return-404', 'trust-pages', 'markdown-urls',
].map((rule) => [rule, 'fail']));

describe('a site that sends every unknown address to a sign-in', () => {
  it.each<[string, (url: string) => Page]>([
    ['on the site', () => ({ to: '/login' })],
    ['on the site, with the way back', (url) => ({ to: `/login?next=${encodeURIComponent(new URL(url).pathname)}` })],
    ['on another domain', () => ({ to: 'https://idp.test/signin' })],
    ['on another domain, at an address without a word for it', () => ({ to: 'https://idp.test/start?from=a' })],
    ['at the start of an account', () => ({ to: '/account/start' })],
  ])('is judged on what it lacks: %s', async (_, elsewhere) => {
    const { asked, of } = await scan({}, elsewhere);
    expect(of).toMatchObject({ ...ABSENT, 'ai-crawlers-allowed': 'pass' });
    expect(asked.filter((url) => /login|idp/.test(url))).toEqual([]);
  });

  const login = () => ({ to: '/login' });

  it('is judged on its API', async () => {
    const spec = { openapi: '3.1.0', servers: [{ url: '/' }], paths: { '/items': { get: { responses: { 200: {} } } } } };
    expect((await scan({ '/openapi.json': data(spec) }, login)).of).toMatchObject({ 'api-catalog': 'fail', 'agent-task-access': 'warn' });
  });

  it('is judged on its MCP server', async () => {
    const poppy = data({ protocol_version: '1.0', apis: [{ type: 'mcp', url: '/mcp' }] });
    expect((await scan({ [POPPY]: poppy, '/mcp': { status: 401 } }, login)).of).toMatchObject({ 'mcp-server-card': 'fail' });
  });

  it('is judged as a store', async () => {
    const product = { '@context': 'https://schema.org', '@type': 'Product', name: 'x', offers: { '@type': 'Offer', price: '1', priceCurrency: 'USD' } };
    const home = page(`<a href="/cart">Cart</a><script type="application/ld+json">${JSON.stringify(product)}</script>`);
    expect((await scan({ '/': home }, login)).of).toMatchObject({ acp: 'warn', ucp: 'warn', 'agent-checkout': 'warn' });
  });
});

describe('a site whose home page leads to an act', () => {
  it('is not asked there, and its page is not judged', async () => {
    const { asked, of } = await scan({ '/': { to: '/cart' } }, () => ({ status: 404 }));
    expect(asked).not.toContain(`${SITE}cart`);
    expect(of).toMatchObject({ 'no-login-wall': 'skip', 'document-title': 'skip', hsts: 'skip' });
  });
});

describe('a site whose home page leads to a sign-in', () => {
  it.each(['/login', 'https://sso.a.test/realms/m/protocol/openid-connect/auth?client_id=1&state=2'])('is behind a login, and its page is not judged: %s', async (to) => {
    const { asked, of } = await scan({ '/': { to } }, () => ({ status: 404 }));
    expect(asked).not.toContain(new URL(to, SITE).href);
    expect(of).toMatchObject({
      'no-login-wall': 'warn', 'document-title': 'skip', 'heading-order': 'skip', hsts: 'skip', 'site-identity': 'skip', 'pricing-page': 'skip', 'auth-md': 'skip',
      'redirects-are-simple': to.startsWith('/') ? 'skip' : 'warn', https: 'pass', 'robots-txt': 'fail', 'ai-catalog': 'fail', 'agent-task-access': 'skip',
    });
  });
});
