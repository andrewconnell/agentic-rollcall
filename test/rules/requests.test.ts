// What the checks send, on sites that would lead a request to an address that
// does something. Each test goes by the list of requests that were sent.
import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/rules/index.ts';
import { context, SITE, type Canned, type World } from './context.ts';
import { catalog, CARD_TYPE, current, html, json, POPPY, poppyWith } from './mcp.ts';

const AI = '/.well-known/ai-catalog.json';
const siteRules = [...CHECKS.values()].flatMap((check) => (check.judges === 'site' ? [check] : []));

// runs every site check, or those given, at once as the scanner does
async function run(files: Record<string, Canned>, world: World = {}, rules?: string[]) {
  const { ctx, asked, sent } = context({ '/': html('Hi'), ...files }, [SITE], world);
  const chosen = siteRules.filter(({ rule }) => rules === undefined || rules.includes(rule));
  const settled = await Promise.allSettled(chosen.map((check) => check.run(ctx)));
  const failed = chosen.filter((_, index) => {
    const each = settled[index]!;
    return each.status === 'fulfilled' && each.value.status === 'fail';
  }).map(({ rule }) => rule);
  return { asked, sent, failed };
}
const elsewhere = (asked: string[]) => asked.filter((url) => new URL(url).hostname !== 'a.test');

describe('a file that the site names', () => {
  it.each<[string, Record<string, Canned>, string]>([
    ['an MCP card that redirects to a logout', { [AI]: catalog({ url: 'https://ok.test/card' }), 'https://ok.test/card': { to: `${SITE}logout?now=1` } }, `${SITE}logout?now=1`],
    ['an API description that redirects to a transfer', {
      [AI]: catalog({ type: 'application/openapi+json', url: '/spec' }), '/spec': { to: 'https://bank.test/transfer?amount=5' },
    }, 'https://bank.test/transfer?amount=5'],
    ['an MCP card at a name that is no file', { [AI]: catalog({ url: '/delete/server' }) }, `${SITE}delete/server`],
    ['an agent card at a cart', { [AI]: catalog({ type: 'application/a2a-agent-card+json', url: '/cart/add?id=1' }) }, `${SITE}cart/add?id=1`],
    ['an agent card that redirects to one', {
      [AI]: catalog({ type: 'application/a2a-agent-card+json', url: '/card' }), '/card': { to: '/cart/add?id=1' },
    }, `${SITE}cart/add?id=1`],
    ['an AI catalog at a logout', { '/': { ...html('Hi'), headers: { link: '</logout>; rel="ai-catalog"' } } }, `${SITE}logout`],
    ['an AI catalog that redirects to one', {
      '/': { ...html('Hi'), headers: { link: '</cat>; rel="ai-catalog"' } }, '/cat': { to: '/logout?now=1' },
    }, `${SITE}logout?now=1`],
    ['a sitemap that redirects to one', { '/robots.txt': { body: `Sitemap: ${SITE}sitemap-a.xml` }, '/sitemap-a.xml': { to: '/logout?now=1' } }, `${SITE}logout?now=1`],
    ['a link of llms.txt that redirects to one', { '/llms.txt': { body: '# T\n[a](/a)' }, '/a': { to: '/logout?now=1' } }, `${SITE}logout?now=1`],
    ['a pricing page that redirects to a purchase', { '/': html('<a href="/pricing">Pricing</a>'), '/pricing': { to: '/buy?plan=1' } }, `${SITE}buy?plan=1`],
  ])('leads no request on: %s', async (_, files, to) => {
    const { asked } = await run(files);
    expect(asked).not.toContain(to);
    expect(asked.length).toBeGreaterThan(20);
  });

  it('is not asked on a private network, by its name or by where that leads', async () => {
    const internal = ['http://kubernetes.default.svc/api/v1', 'http://10.0.0.5.nip.io:8080/job/x', 'https://both.test/mcp', 'http://kubernetes.default/api'];
    const world = { addresses: { '10.0.0.5.nip.io': ['10.0.0.5'], 'both.test': ['93.184.216.34', '10.0.0.1'], 'kubernetes.default': [] } };
    for (const url of internal) {
      const remote = { data: { name: 'n', version: '1', description: 'd', remotes: [{ type: 'streamable-http', url }] } };
      const { sent } = await run({ [AI]: catalog({ url }, remote), [POPPY]: poppyWith(url) }, world);
      expect(sent.filter((each) => new URL(each.url).host === new URL(url).host), url).toEqual([]);
    }
  });
});

describe('an address that the scanner guesses', () => {
  const start = 'https://idp.test/authorize?client_id=1';

  it('leads no request to another site, whatever rule asks for it', async () => {
    const { asked, failed } = await run({ 'http://a.test/': { to: SITE } }, { rest: { to: start } });
    expect(asked.length).toBeGreaterThan(20);
    expect(elsewhere(asked)).toEqual([]);
    // what the bare home page itself lacks
    expect(failed).toEqual(['hsts', 'content-security-policy', 'nosniff', 'frame-protection', 'referrer-policy', 'site-identity']);
  });

  it('does not make a check fail when its file is on another domain', async () => {
    const away = (path: string) => ({ [path]: { to: `https://other.test${path}` }, [`https://other.test${path}`]: json({ entries: [], organization: {} }) });
    const { asked, failed } = await run({ ...away(AI), ...away(POPPY) }, {}, ['ai-catalog', 'personal-agent-protocol']);
    expect(failed).toEqual([]);
    expect(elsewhere(asked)).toEqual([]);
  });
});

describe('an operation that is described as paid', () => {
  const answers = { 200: { content: { 'application/json': {} } } };
  const files = {
    '/openapi.json': json({
      openapi: '3.1.0', servers: [{ url: '/api' }], paths: {
        '/gen': { get: { responses: { ...answers, 402: {} } } },
        '/reports': { get: { 'x-payment-info': { price: { amount: '1' } }, responses: answers } },
        '/items': { get: { responses: answers } },
      },
    }),
    '/api/items': json({}), '/api/gen': json({}), '/api/reports': json({}),
  };
  const PAYMENT = ['x402', 'mpp', 'agent-checkout'];

  it('is asked by the payment rules alone', async () => {
    const free = await run(files, {}, siteRules.map(({ rule }) => rule).filter((rule) => !PAYMENT.includes(rule)));
    expect(free.asked.filter((url) => /\/api\/(gen|reports)/.test(url))).toEqual([]);
    expect(free.asked).toContain(`${SITE}api/items`);
    const paid = await run(files, {}, PAYMENT);
    expect(paid.asked.filter((url) => url.includes('/api/')).sort()).toEqual([`${SITE}api/gen`, `${SITE}api/reports`]);
  });
});

describe('a run', () => {
  it('sends no GET twice, but for one that first wanted no body', async () => {
    const files = { '/openapi.json': json({ openapi: '3.1.0', paths: { '/a': { get: { responses: { 402: {} } } } } }), '/docs': html('Docs'), '/pricing': html('$5'),
      '/': html('<a href="/docs">Docs</a><a href="/pricing">Pricing</a>') };
    const { sent } = await run(files, {}, siteRules.map(({ rule }) => rule).filter((rule) => rule !== 'no-bot-interference'));
    const keys = sent.filter(({ method }) => method === 'GET').map((each) => JSON.stringify(each));
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });
});

describe('a home page that is data', () => {
  const data = json({ ok: true });

  it.each(['agent-task-access', 'auth-md'])('is a reason for %s to skip', async (rule) => {
    const { ctx } = context({ '/': data });
    const check = siteRules.find((each) => each.rule === rule)!;
    await expect(check.run(ctx)).resolves.toMatchObject({ status: 'skip', message: expect.stringContaining(`${SITE} is not a web page`) });
  });

  it('can name the AI catalog in its header', async () => {
    const { ctx } = context({ '/': { ...data, headers: { link: `<${AI}>; rel="ai-catalog"` } }, [AI]: catalog({ url: '/c' }) });
    await expect(siteRules.find(({ rule }) => rule === 'ai-catalog')!.run(ctx)).resolves.toHaveProperty('status', 'pass');
  });
});

describe('what could not be asked', () => {
  const world = { addresses: { 'mcp.a.test': ['10.0.0.1'] } };
  const judge = async (rule: string, files: Record<string, Canned>) =>
    siteRules.find((each) => each.rule === rule)!.run(context({ '/': html('Hi'), ...files }, [SITE], world).ctx);

  it('leaves an MCP server unjudged, named or linked', async () => {
    const why = 'mcp.a.test resolves to a private or local address, which is not asked';
    await expect(judge('mcp-server-responds', { [POPPY]: poppyWith('https://mcp.a.test/x') })).resolves
      .toEqual({ status: 'skip', message: `https://mcp.a.test/x was not asked: ${why}` });
    await expect(judge('mcp-server-responds', { '/': html('<a href="https://mcp.a.test/x">x</a>') })).resolves
      .toEqual({ status: 'skip', message: `https://mcp.a.test/x may be an MCP server: it was not asked: ${why}` });
  });

  it('only warns of a missing card when a file that may be one was not asked', async () => {
    const files = { [POPPY]: poppyWith('/mcp'), '/mcp': current() };
    await expect(judge('mcp-server-card', files)).resolves.toHaveProperty('status', 'fail');
    await expect(judge('mcp-server-card', { ...files, '/.well-known/mcp.json': { to: 'https://b.test/x' } })).resolves.toHaveProperty('status', 'warn');
    expect(CARD_TYPE).toContain('card');
  });

  it('does not fail a site for an agent card that was not asked', async () => {
    const named = { [AI]: catalog({ type: 'application/a2a-agent-card+json', url: '/logout' }) };
    await expect(judge('a2a-agent-card', named)).rejects.toThrow(`${SITE}logout was not asked`);
    await expect(judge('a2a-agent-card', { ...named, '/.well-known/agent.json': { status: 500 } })).rejects.toThrow('answered 500');
  });
});

describe('a web page in place of an answer of the API', () => {
  const spec = (servers: object = { servers: [{ url: '/v1' }] }) => json({ openapi: '3.1.0', ...servers, paths: { '/items': { get: { responses: { 200: {} } } } } });
  const judge = async (rule: string, files: Record<string, Canned>, world: World = {}) =>
    siteRules.find((each) => each.rule === rule)!.run(context({ '/': html('Hi'), ...files }, [SITE], world).ctx);

  it.each(['api-rate-limits', 'cors-policy'])('is not judged by %s', async (rule) => {
    const message = 'every address of the API that was asked answered with a web page, so no answer of the API was seen';
    // an app shell for every address
    await expect(judge(rule, { '/openapi.json': spec() }, { rest: html('App') })).resolves.toEqual({ status: 'skip', message });
  });

  it('is told from the answer to a request from another origin', async () => {
    const items: Canned = (_, headers) => (headers.has('origin') ? html('App') : json({}));
    await expect(judge('cors-policy', { '/openapi.json': spec(), '/v1/items': items })).resolves.toHaveProperty('status', 'skip');
  });

  it('only warns in api-errors when the document names no server', async () => {
    const page = { ...html('No'), status: 404 };
    const paths = json({ openapi: '3.1.0', paths: { '/v1/a': {}, '/v1/b': {} } });
    await expect(judge('api-errors', { '/openapi.json': paths }, { rest: page })).resolves.toHaveProperty('status', 'warn');
    await expect(judge('api-errors', { '/openapi.json': spec() }, { rest: page })).resolves.toHaveProperty('status', 'fail');
  });
});

describe('a description that could not be read', () => {
  it('is an error of one check', async () => {
    const files = { '/': { ...html('Hi'), headers: { link: '</d>; rel="service-desc"' } }, '/d': { status: 503 } };
    const rules = ['openapi-published', 'openapi-detail', 'openapi-works', 'api-errors', 'api-rate-limits', 'cors-policy', 'auth-md', 'oauth-chain-complete'];
    const { ctx } = context(files);
    const settled = await Promise.allSettled(rules.map((rule) => siteRules.find((each) => each.rule === rule)!.run(ctx)));
    const errors = settled.flatMap((each, index) => (each.status === 'rejected' && (each.reason as Error).name === 'Error'
      && !(each.reason as Error).message.startsWith('no description') ? [rules[index]] : []));
    expect(errors).toEqual(['openapi-published']);
  });
});
