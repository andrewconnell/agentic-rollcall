// What the checks send, on sites that would lead a request to an address that
// does something. Each test goes by the list of requests that were sent.
import { describe, expect, it } from 'vitest';
import { MISSING_PATH, parseHtml } from '../../src/own/check.ts';
import { findingFrom } from '../../src/own/files.ts';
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
    // every file is absent, as for the address that does not exist
    expect(failed).toEqual(expect.arrayContaining(['robots-txt', 'llms-txt', 'ai-catalog', 'missing-pages-return-404', 'trust-pages']));
  });

  it('does not make a check fail when its file is on another domain', async () => {
    const away = (path: string) => ({ [path]: { to: `https://other.test${path}` }, [`https://other.test${path}`]: json({ entries: [], organization: {} }) });
    const { asked, failed } = await run({ ...away(AI), ...away(POPPY) }, {}, ['ai-catalog', 'personal-agent-protocol']);
    expect(failed).toEqual([]);
    expect(elsewhere(asked)).toEqual([]);
  });
});

describe('one usual file that is on another domain', () => {
  // the others answer 404, so it may be the file
  const away = (path: string): Record<string, Canned> => ({ [path]: { to: `https://b.test${path}` } });
  const judge = async (rule: string, files: Record<string, Canned>) =>
    findingFrom(() => siteRules.find((each) => each.rule === rule)!.run(context({ '/': html('Hi'), ...files }).ctx));

  it('leaves ai-txt open, unless the other address has it', async () => {
    await expect(judge('ai-txt', away('/ai.txt'))).resolves.toHaveProperty('status', 'skip');
    await expect(judge('ai-txt', { ...away('/ai.txt'), '/.well-known/ai.txt': { body: 'User-Agent: *' } })).resolves.toHaveProperty('status', 'pass');
    await expect(judge('ai-txt', { '/ai.txt': new Error('reset') })).rejects.toThrow('reset');
  });

  it('leaves the payment terms and the documentation open', async () => {
    await expect(judge('x402', away('/openapi.json'))).resolves.toHaveProperty('status', 'skip');
    await expect(judge('sdk-or-cli', { ...away('/docs'), '/': html('<a href="/docs">Docs</a>') })).resolves.toHaveProperty('status', 'warn');
    for (const path of ['/docs', '/llms.txt']) await expect(judge('sdk-or-cli', away(path)), path).resolves.toHaveProperty('status', 'skip');
  });
});

describe('the rules on AI crawlers, listings and the age of articles', () => {
  const RULES = ['listing-structured-data', 'content-refreshed', 'pages-open-to-ai-search', 'training-policy-consistent', 'ai-crawler-response-time'];
  const pages = [SITE, `${SITE}category/a`, `${SITE}moved`, `${SITE}private`];

  async function judgeAll(robots: Canned) {
    const { ctx, sent } = context({
      '/': html('Hi'), '/category/a': html('<a href="/logout">Out</a>'), '/robots.txt': robots,
      '/moved': { to: '/login?next=1' }, '/private': { to: 'http://10.0.0.5/' },
    }, pages);
    for (const rule of RULES) {
      const check = CHECKS.get(rule)!;
      const work = check.judges === 'site' ? () => check.run(ctx) : async () => {
        const response = await ctx.fetcher.get(pages[1]!);
        return check.run({ url: pages[1]!, response, html: parseHtml(response.body) }, ctx);
      };
      await findingFrom(work);
    }
    return sent.map(({ url, method, headers }) => `${method} ${url} ${headers['user-agent']!.split('/')[0]}`).sort();
  }

  it('ask for pages of the run and robots.txt, and for nothing that these lead to', async () => {
    const bot = pages.map((url) => `GET ${url} GPTBot`);
    const plain = [`GET ${pages[1]} agentic-rollcall`, `GET ${SITE}robots.txt agentic-rollcall`];
    await expect(judgeAll({ body: 'User-agent: *' })).resolves.toEqual([...bot, ...plain].sort());
    // It may close pages to the crawler, so none is timed. One more request tells a robots.txt on another domain from an address that does not exist
    const missing = `GET ${new URL(MISSING_PATH, SITE).href} agentic-rollcall`;
    await expect(judgeAll({ to: 'https://b.test/robots.txt' })).resolves.toEqual([...plain, missing].sort());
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

describe('an operation that only another document describes as paid', () => {
  it('is not asked by the rules of the API', async () => {
    const free = { get: { responses: { 200: {} } } };
    const paid = { get: { responses: { 200: {}, 402: {} } } };
    const files = {
      '/': { ...html('Hi'), headers: { link: '</spec>; rel="service-desc"' } },
      '/spec': json({ openapi: '3.1.0', servers: [{ url: '/' }], paths: { '/api/gen': free, '/api/items': free, '/same': free } }),
      '/openapi.json': json({ openapi: '3.1.0', servers: [{ url: '/api/' }], paths: { '/gen': paid, '/same': paid, '/items': free, '/buy': { post: paid.get } } }),
    };
    const { asked } = await run(files, {}, ['openapi-works', 'api-rate-limits', 'cors-policy']);
    expect(asked).toContain(`${SITE}api/items`);
    expect(asked.filter((url) => /gen|same/.test(url))).toEqual([]);

    // without an answer nothing says that an operation is free
    const doubtful = { ...files, '/openapi.json': { status: 503 } };
    expect((await run(doubtful, {}, ['openapi-works', 'api-rate-limits', 'cors-policy'])).asked.filter((url) => /gen|same|items/.test(url))).toEqual([]);
    const { ctx } = context(doubtful);
    await expect(siteRules.find(({ rule }) => rule === 'openapi-works')!.run(ctx)).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining(`perhaps paid, as ${SITE}openapi.json answered 503`),
    });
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
