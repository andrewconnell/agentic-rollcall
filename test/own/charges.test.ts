import { describe, expect, it } from 'vitest';
import { MOST_ASKED, paywallOf, readCharges } from '../../src/own/charges.ts';
import type { Fetched } from '../../src/own/fetcher.ts';
import { refusalOf } from '../../src/own/refusal.ts';
import { context, SITE, type Answer, type Canned } from '../rules/context.ts';

const json = (value: unknown, over: Answer = {}): Answer => ({ body: JSON.stringify(value), type: 'application/json', ...over });
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');
const ACCEPT = { scheme: 'exact', network: 'base', payTo: '0x1', maxAmountRequired: '1' };
const V1 = { x402Version: 1, accepts: [ACCEPT] };
const V2 = { x402Version: 2, accepts: [{ scheme: 'exact', network: 'eip155:8453', payTo: '0x1', amount: '1' }] };

const wall = (body: string, headers: Record<string, string> = {}, status = 402): ReturnType<typeof paywallOf> => paywallOf({
  url: SITE, finalUrl: SITE, status, headers: new Headers(headers), body, bytes: 0, truncated: false, redirects: [], waited: 0,
} as Fetched);

describe('paywallOf', () => {
  it('is null for another status', () => expect(wall(JSON.stringify(V1), {}, 200)).toBeNull());

  it.each([
    ['version 1 in the body', JSON.stringify(V1), {}, 'terms', false],
    ['version 2 in the header', '{}', { 'payment-required': b64(V2) }, 'terms', false],
    ['no accepted payment', JSON.stringify({ x402Version: 1, accepts: [] }), {}, 'incomplete', false],
    ['accepts without what to pay', JSON.stringify({ x402Version: 1, accepts: [1, { scheme: 'exact' }] }), {}, 'incomplete', false],
    ['no list of accepts', JSON.stringify({ x402Version: 1 }), {}, 'incomplete', false],
    ['a header that is not JSON', '{}', { 'payment-required': '%%%' }, 'incomplete', false],
    ['a header that is not JSON beside terms', JSON.stringify(V1), { 'payment-required': 'aGVsbG8=' }, 'terms', false],
    ['a header that is no x402', JSON.stringify(V1), { 'payment-required': b64({ a: 1 }) }, 'terms', false],
    ['neither a header nor a body of x402', '{}', { 'payment-required': b64({ a: 1 }) }, null, false],
    ['a card declined', '{"error":"card_declined"}', {}, null, false],
    ['a string version', JSON.stringify({ x402Version: '1', accepts: [ACCEPT] }), {}, null, false],
    ['a web page', '<!doctype html><p>Pay your bill', {}, null, false],
    ['MPP after another challenge', '', { 'www-authenticate': 'Bearer realm="a", Payment id="b"' }, null, true],
    ['MPP in small letters', '', { 'www-authenticate': 'payment id="b", method="x"' }, null, true],
    ['Payment without a parameter', '', { 'www-authenticate': 'Payment' }, null, false],
    ['another scheme', '', { 'www-authenticate': 'XPayment id="b"' }, null, false],
    ['both', JSON.stringify(V1), { 'www-authenticate': 'Payment id="b"' }, 'terms', true],
  ])('reads %s', (_name, body, headers, x402, mpp) => {
    expect(wall(body, headers)).toEqual({ url: SITE, x402, mpp });
  });

  it('takes a long header in linear time', () => {
    const started = performance.now();
    wall('', { 'www-authenticate': `${','.repeat(100_000)}Payment${' '.repeat(100_000)}x` });
    expect(performance.now() - started).toBeLessThan(500);
  });
});

// what is asked before the first operation
const FILES = [SITE, `${SITE}openapi.json`, `${SITE}.well-known/acp.json`, `${SITE}.well-known/ucp`];
const PAID = { offers: [{ intent: 'charge', method: 'tempo', amount: '100' }] };
const doc = (paths: Record<string, unknown>, more: Record<string, unknown> = {}) => json({ openapi: '3.1.0', paths, ...more });
const get = (more: Record<string, unknown> = {}) => ({ get: { 'x-payment-info': PAID, ...more } });
const read = (files: Record<string, Canned>, pages: string[] = [SITE]) => readCharges(context(files, pages).ctx);
const operations = async (paths: Record<string, unknown>, files: Record<string, Canned> = {}, more: Record<string, unknown> = {}) =>
  (await read({ '/': { body: '' }, '/openapi.json': doc(paths, more), ...files })).operations;
const offer = async (info: unknown) => (await operations({ '/r': { post: { 'x-payment-info': info } } }))[0]!;

describe('readCharges', () => {
  it('collects the 402 answers of the pages of the site', async () => {
    const charges = await read({
      '/': json(V1, { status: 402 }), '/p': { status: 404 }, '/q': { to: 'https://other.example/' },
      'https://other.example/': json(V1, { status: 402 }),
    }, [SITE, `${SITE}p`, `${SITE}q`]);
    expect(charges.paywalls).toEqual([{ url: SITE, x402: 'terms', mpp: false }]);
    expect(charges.unread).toBeNull();
    expect(charges.document).toEqual({ url: `${SITE}openapi.json`, none: 'answered 404', unsure: false });
  });

  it('asks each address once, and works it out once for a context', async () => {
    const { ctx, asked } = context({ '/': { body: '' } }, [SITE]);
    const [first, second] = [readCharges(ctx), readCharges(ctx)];
    expect(first).toBe(second);
    await first;
    expect(asked).toEqual([SITE, `${SITE}openapi.json`]);
  });

  it.each([
    ['no openapi', { paths: {} }], ['no paths', { openapi: '3' }], ['a list of paths', { swagger: '2', paths: [] }],
  ])('takes a document with %s for none', async (_name, value) => {
    expect((await read({ '/openapi.json': json(value) })).document).toMatchObject({ none: 'is JSON, but not of this kind' });
  });

  it('lists the operations that are priced or declare a 402', async () => {
    const found = await operations({
      '/a': { get: {}, post: { responses: { 402: {} } }, summary: 'x', $ref: '#/x', parameters: [] },
      '/b': { $ref: '#/components/pathItems/b' },
      '/c': { put: 'x', delete: { 'x-payment-info': 1 }, patch: { 'x-payment-info': PAID } },
      'x-note': { get: { 'x-payment-info': PAID } },
      '/d': 3,
    });
    expect(found.map(({ name, priced, declares402 }) => [name, priced, declares402]))
      .toEqual([['POST /a', false, true], ['PATCH /c', true, false]]);
    expect(found[0]!.protocols).toEqual({ x402: false, mpp: null });
    expect(found[0]!.fault).toBeNull();
  });

  it.each([
    ['offers', PAID, false, 'complete', null],
    ['a flat offer', { intent: 'charge', method: 'tempo', amount: '0.02' }, false, 'incomplete', 'an offer has an amount that is not a whole number'],
    ['an amount of 007', { intent: 'a', method: 'b', amount: '007' }, false, 'incomplete', 'an offer has an amount that is not a whole number'],
    ['an amount of 0', { intent: 'a', method: 'b', amount: '0' }, false, 'complete', null],
    ['a null amount', { intent: 'a', method: 'b', amount: null }, false, 'complete', null],
    ['no amount', { intent: 'a', method: 'b' }, false, 'incomplete', 'an offer has no amount'],
    ['no method', { offers: [{ intent: 'a', amount: '1' }] }, false, 'incomplete', 'an offer has no method'],
    ['no intent', { method: 'a', amount: '1' }, false, 'incomplete', 'an offer has no intent'],
    ['one good offer of two', { offers: [{}, { intent: 'a', method: 'b', amount: '1' }] }, false, 'complete', null],
    ['an empty list of offers', { offers: [1] }, false, 'incomplete', 'x-payment-info has no offers'],
    ['x402 alone', { price: { amount: '1' }, protocols: [{ x402: {} }] }, true, null, null],
    ['both protocols', { price: { amount: '1' }, protocols: [{ x402: {} }, { mpp: { method: 'm', intent: 'i' } }] }, true, 'complete', null],
    ['a dynamic price', { price: { mode: 'dynamic' }, protocols: [{ mpp: { method: 'm', intent: 'i' } }] }, false, 'complete', null],
    ['no price', { protocols: [{ mpp: { method: 'm', intent: 'i' } }] }, false, 'incomplete', 'the operation has no price amount'],
    ['mpp as a name', { price: { amount: '1' }, protocols: ['mpp'] }, false, 'incomplete', 'the mpp protocol has no method'],
    ['mpp without intent', { price: { amount: '1' }, protocols: [{ mpp: { method: 'm' } }] }, false, 'incomplete', 'the mpp protocol has no intent'],
    ['another protocol', { protocols: ['l402', 1] }, false, null, null],
    ['an empty list of protocols', { protocols: [] }, false, 'incomplete', 'x-payment-info has no offers'],
    ['something else', { price: '1' }, false, 'incomplete', 'x-payment-info has no offers'],
    ['an amount and a network, as of x402', { amount: '0.01', network: 'base' }, false, 'incomplete', 'x-payment-info has no offers'],
  ])('reads %s', async (_name, info, x402, mpp, fault) => {
    expect(await offer(info)).toMatchObject({ priced: true, protocols: { x402, mpp }, fault });
  });

  it('asks a priced operation with a GET without a payment, and keeps its answer', async () => {
    const sent: Headers[] = [];
    const charges = await read({
      '/': { body: '' }, '/openapi.json': doc({ '/reports': get() }),
      '/reports': (_agent, headers) => { sent.push(headers); return json(V1, { status: 402 }); },
    });
    const paywall = { url: `${SITE}reports`, x402: 'terms', mpp: false };
    expect(charges.operations[0]!.answer).toEqual(paywall);
    expect(charges.paywalls).toEqual([paywall]);
    for (const name of ['x-payment', 'payment-signature', 'authorization']) expect(sent[0]!.get(name)).toBeNull();
  });

  it('gives the status of an answer that is not 402', async () => {
    const [found] = await operations({ '/r': get() }, { '/r': { body: 'ok' } });
    expect(found!.answer).toBe(200);
  });

  it('keeps one paywall for an operation that is also a page', async () => {
    const charges = await read({ '/openapi.json': doc({ '/r': get() }), '/r': json(V1, { status: 402 }) }, [`${SITE}r`]);
    expect(charges.paywalls).toHaveLength(1);
  });

  it.each([
    ['a POST', { '/r': { post: { 'x-payment-info': PAID } } }, {}],
    ['a path with a variable', { '/r/{id}': get() }, {}],
    ['a required parameter', { '/r': get({ parameters: [{ name: 'q', in: 'query', required: true }] }) }, {}],
    ['a parameter by reference', { '/r': get({ parameters: [{ $ref: '#/p' }] }) }, {}],
    ['a required parameter of the path', { '/r': { ...get(), parameters: [{ required: true }] } }, {}],
    ['a method beside a reference', { '/r': { ...get(), $ref: '#/components/pathItems/r' } }, {}],
    ['parameters that are no list', { '/r': get({ parameters: { q: { required: true } } }) }, {}],
    ['a parameter that is no object', { '/r': get({ parameters: ['q'] }) }, {}],
    ['a parameter in the path', { '/r': get({ parameters: [{ name: 'r', in: 'path' }] }) }, {}],
    ['a server on a subdomain', { '/r': get() }, { servers: [{ url: 'http://internal.a.test/' }] }],
    ['a server on www.', { '/r': get() }, { servers: [{ url: 'https://www.a.test/v3' }] }],
    ['a server on another port', { '/r': get() }, { servers: [{ url: 'https://a.test:6379/' }] }],
    ['a server on another scheme', { '/r': get() }, { servers: [{ url: 'http://a.test/' }] }],
    ['a private server', { '/r': get() }, { servers: [{ url: 'http://169.254.169.254/' }] }],
    ['a server that is a blob', { '/r': get() }, { servers: [{ url: 'blob:https://a.test/x' }] }],
    ['a server that is a blob with a user', { '/r': get() }, { servers: [{ url: 'blob:https:u:p@a.test/x' }] }],
    ['a server that is a blob of another host', { '/r': get() }, { servers: [{ url: 'blob:http:127.0.0.1:1/x' }] }],
    ['a path that leads to another host', { '//evil.example/r': get(), '/\\evil.example/r': get() }, {}],
    ['a path that cannot be read', { '//[': get() }, {}],
    ['a server with a query', { '/r': get() }, { servers: [{ url: '/?add-to-cart=1&x=' }] }],
    ['a server on another host', { '/r': get() }, { servers: [{ url: 'https://api.example.com' }] }],
    ['a server with a variable', { '/r': get() }, { servers: [{ url: 'https://{h}.a.test' }] }],
    ['a server that cannot be read', { '/r': get() }, { servers: [{ url: 'https://[' }] }],
    ['a server that is no object', { '/r': get() }, { servers: ['https://a.test'] }],
    ['a server without a URL', { '/r': get() }, { servers: [{}] }],
    ['a checkout', { '/checkout': get() }, {}],
    ['a cart', { '/api/Cart.php': get() }, {}],
    ['a path that leads to a checkout', { '/r/../checkout': get() }, {}],
    ['a server under a checkout', { '/r': get() }, { servers: [{ url: '/checkout' }] }],
    ['a checkout session', { '/checkout_sessions': get() }, {}],
    ['an order', { '/api/orders': get() }, {}],
    ['an order action', { '/v1/createOrder': get() }, {}],
    ['a place-order action', { '/place-order': get() }, {}],
    ['a purchase', { '/purchase': get() }, {}],
    ['a payment', { '/payments/methods': get() }, {}],
    ['an action to pay', { '/invoice_pay': get() }, {}],
    ['an action to buy', { '/buy.php': get() }, {}],
    ['what is neither priced nor declares 402', { '/r': { get: {} } }, {}],
  ])('does not ask %s', async (_name, paths, more) => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc(paths, more) });
    await readCharges(ctx);
    expect(asked).toEqual([SITE, `${SITE}openapi.json`]);
  });

  it.each([
    ['a relative server of the document', {}, { servers: [{ url: '/v1/' }] }, 'v1/r'],
    ['the server of the path item', { servers: [{ url: 'v2' }] }, { servers: [{ url: '/v1' }] }, 'v2/r'],
    ['the server of the operation', { get: { 'x-payment-info': PAID, servers: [{ url: 'https://a.test/v3' }] }, servers: [{ url: '/v2' }] }, {}, 'v3/r'],
    ['an empty list of servers', {}, { servers: [] }, 'r'],
  ])('asks at %s', async (_name, item, more, at) => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ '/r': { ...get(), ...item } }, more) });
    await readCharges(ctx);
    expect(asked.at(-1)).toBe(new URL(at, SITE).href);
  });

  it('asks no more than the most, those that are priced first', async () => {
    const paths: Record<string, unknown> = { '/declared': { get: { responses: { 402: {} } } } };
    for (let i = 0; i < 6; i += 1) paths[`/r${i}`] = get();
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc(paths) });
    const charges = await readCharges(ctx);
    expect(MOST_ASKED).toBe(5);
    expect(asked.slice(4)).toEqual([0, 1, 2, 3, 4].map((i) => `${SITE}r${i}`));
    expect(charges.operations.filter(({ leftOut }) => leftOut === 'was not asked: the limit of 5 was reached').map(({ name }) => name))
      .toEqual(['GET /declared', 'GET /r5']);
    expect(charges.leftOut).toBeNull();   // those that were asked decide
  });

  it('asks an operation that only declares a 402', async () => {
    const [found] = await operations({ '/d': { get: { responses: { 402: {} } } } }, { '/d': { status: 402 } });
    expect(found!.answer).toEqual({ url: `${SITE}d`, x402: null, mpp: false });
  });

  it.each([
    '/cart/add?id=1', '/report/', 'https://other.example/', 'https://shop.a.test/', 'http://169.254.169.254/latest/meta-data',
    'http://127.0.0.1:6379/',
  ])('does not follow a redirect of an operation to %s', async (to) => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': doc({ '/report': get() }), '/report': { to }, [to]: json(V1, { status: 402 }),
    });
    const { operations: found, paywalls, unread, leftOut } = await readCharges(ctx);
    expect(asked).toEqual([...FILES, `${SITE}report`]);
    expect(found[0]!.answer).toBeNull();
    expect([paywalls, unread]).toEqual([[], null]);
    expect(leftOut).toBe('GET /report was not judged: the operation redirects, and a redirect is not followed');
  });

  it('follows no redirect of an operation that is also a page of the run', async () => {
    const files = { '/openapi.json': doc({ '/r': get() }), '/r': { to: '/s' }, '/s': json(V1, { status: 402 }) };
    expect((await read(files, [`${SITE}r`])).operations[0]!.answer).toBeNull();
  });

  it('does not read a 3xx without an address as a status', async () => {
    const [found] = await operations({ '/r': get() }, { '/r': { status: 300 } });
    expect(found!.answer).toBeNull();
  });

  it.each([
    ['the document throws', { '/openapi.json': { status: 503 } }, 'openapi.json answered 503'],
    ['an operation is rejected', { '/openapi.json': doc({ '/r': get() }), '/r': new Error('boom') }, 'boom'],
    ['an operation answers 429', { '/openapi.json': doc({ '/r': get() }), '/r': { status: 429 } }, 'r answered 429'],
    ['no page can be read', { '/': { status: 500 }, '/p': new Error('boom') }, 'answered 500'],
  ])('says what was not read when %s', async (_name, files, unread) => {
    const charges = await read(files as Record<string, Canned>, [SITE, `${SITE}p`]);
    expect(charges.unread).toContain(unread);
  });

  it('marks a document that threw as unsure', async () => {
    expect((await read({ '/openapi.json': new Error('boom') })).document)
      .toEqual({ url: `${SITE}openapi.json`, none: 'boom', unsure: true });
  });

  it('does not set unread for one page that cannot be read', async () => {
    expect((await read({ '/': { status: 500 }, '/p': { body: '' } }, [SITE, `${SITE}p`])).unread).toBeNull();
  });

  it('reads no more than 10,000 operations, and says so', async () => {
    const paths: Record<string, unknown> = {};
    for (let i = 0; i < 10_001; i += 1) paths[`/r${i}`] = { get: { 'x-payment-info': {} } };
    const { ctx } = context({ '/openapi.json': doc(paths, { servers: [{ url: 'https://b.example/' }] }) });
    const charges = await readCharges(ctx);
    expect(charges.operations).toHaveLength(10_000);
    expect(charges.unread).toBe(`${SITE}openapi.json has more than 10000 operations; the rest were not read`);
  });

  it.each([
    ['a server on the site under a checkout', `/checkout/${'a'.repeat(1_000_000)}`],
    ['a long server on the site', `/v1/${'a'.repeat(1_000_000)}`],
  ])('takes %s in linear time', async (_name, url) => {
    const paths: Record<string, unknown> = {};
    for (let i = 0; i < 2_000; i += 1) paths[`/r${i}`] = get();
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc(paths, { servers: [{ url }] }) });
    const started = performance.now();
    await readCharges(ctx);
    expect(asked).toHaveLength(2);
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it.each([
    '/cart', '/Checkout', '/api/checkoutSessions', '/CheckoutAPI', '/APIOrder', '/v1/orders', '/buy-now', '/pay_invoice',
    '/purchases', '/payment', '/payments', '/charge', '/charges', '/createSubscribe', '/subscribe',
    '/createorder', '/addtocart', '/buynow', '/prepay', '/v1/autorecharge',
    '/?add-to-cart=12', '/api?action=checkout', '/%63heckout', '/api/%6Frder', '/ch%2565ckout', '/subscriptions',
    '/subscription/new', '/subscription/cancel', '/check-out', '/check_out/start', '/addToBasket', '/basket-add',
    '/shopping-bag/add', '/in-den-warenkorb', '/x/../cart',
  ])('does not ask GET %s, and says so', async (path) => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ [path]: get() }) });
    const { unread, leftOut, operations: found } = await readCharges(ctx);
    expect(asked).toEqual([SITE, `${SITE}openapi.json`]);
    expect(unread).toBeNull();
    expect(leftOut).toBe(`GET ${path} was not asked: ${refusalOf(new URL(path, SITE))}`);
    expect(found[0]!.answer).toBeNull();
  });

  it('judges a path that leaves its server by where it leads', async () => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ '/../r': get() }, { servers: [{ url: '/v1' }] }) });
    expect((await readCharges(ctx)).leftOut).toBeNull();
    expect(asked.at(-1)).toBe(`${SITE}r`);
    const { leftOut } = await read({ '/openapi.json': doc({ '/../checkout': get() }, { servers: [{ url: '/v1' }] }) });
    expect(leftOut).toContain('was not asked');
  });

  it('says so for what a server under a checkout leaves out', async () => {
    const { leftOut } = await read({ '/openapi.json': doc({ '/r': get() }, { servers: [{ url: '/checkout' }] }) });
    expect(leftOut).toBe('GET /r was not asked: its address holds "checkout", and asking it could change something');
  });

  it.each([
    ['https://a.test:6379/', 'its server is not on https://a.test'],
    ['http://internal.a.test/', 'its server is not on https://a.test'],
    ['blob:https://a.test/x', 'its server is not on https://a.test'],
    ['https://{h}.a.test', 'the address of its server cannot be read'],
    ['/v1?x=', 'the address of its server holds a query or a fragment'],
    [`/${'a'.repeat(600)}`, 'the address of its server is too long'],
  ])('says so for what the server %s leaves out', async (url, why) => {
    const { leftOut, unread } = await read({ '/': { body: '' }, '/openapi.json': doc({ '/r': get() }, { servers: [{ url }] }) });
    expect(leftOut).toBe(`GET /r was not asked: ${why}`);
    expect(unread).toBeNull();
  });

  it('says so for a path that leads to another host, and one that cannot be read', async () => {
    const { operations: found } = await read({ '/': { body: '' }, '/openapi.json': doc({ '//evil.example/r': get(), '//[': get() }) });
    expect(found.map((each) => each.leftOut))
      .toEqual(['was not asked: its address is not on https://a.test', 'was not asked: its address cannot be read']);
  });

  it.each([
    [{ operationId: 'cancelSubscription' }, 'its operationId holds "cancel", and asking it could change something'],
    [{ operationId: 'go', summary: 'Places an order' }, 'its summary holds "order", and asking it could change something'],
  ])('does not ask an operation that is named like a change: %o', async (more, why) => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ '/go': get(more) }) });
    expect((await readCharges(ctx)).leftOut).toBe(`GET /go was not asked: ${why}`);
    expect(asked).toEqual([SITE, `${SITE}openapi.json`]);
  });

  // the schemes of the document; the last three are how a payment itself is declared
  const SCHEMES = {
    key: { type: 'apiKey', in: 'header', name: 'X-API-Key' }, bearer: { type: 'http', scheme: 'bearer' },
    wallet: { type: 'apiKey', in: 'header', name: 'SIGN-IN-WITH-X' }, query: { type: 'apiKey', in: 'query', name: 'X-PAYMENT' },
    x402: { type: 'http', scheme: 'bearer' }, odd: { type: 'http', scheme: 5 }, bare: { type: 'apiKey', in: 'header' },
    mpp: { type: 'http', scheme: 'Payment' }, v1: { type: 'apiKey', in: 'header', name: 'X-Payment' },
    v2: { $ref: '#/components/securitySchemes/signature' }, signature: { type: 'apiKey', in: 'header', name: 'PAYMENT-SIGNATURE' },
  };
  const secured = async (security: unknown, root?: unknown) => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': doc({ '/r': get({ security }) }, { security: root, components: { securitySchemes: SCHEMES } }),
    });
    const { leftOut, unread } = await readCharges(ctx);
    expect(unread).toBeNull();
    return { asked, leftOut };
  };

  it.each<[string, unknown, unknown?]>([
    ['on the operation', [{ key: [] }]],
    ['on the document', undefined, [{ bearer: [] }]],
    ['on both', [{ key: [] }], []],
    ['that no scheme explains', [{ missing: [] }]],
    ['by a wallet', [{ wallet: [] }]],
    ['that only has the name of a payment', [{ x402: [] }]],
    ['by a payment header that is a parameter', [{ query: [] }]],
    ['by a scheme that cannot be read', [{ odd: [] }, { bare: [] }]],
    ['beside a payment', [{ mpp: [], bearer: [] }]],
    ['that cannot be read', 'none'],
    ['that is no object', ['mpp']],
  ])('does not ask an operation with a sign-in %s', async (_name, security, root) => {
    expect(await secured(security, root)).toEqual({
      asked: [SITE, `${SITE}openapi.json`], leftOut: 'GET /r was not asked: it needs a sign-in',
    });
  });

  it.each<[string, unknown, unknown?]>([
    ['no requirement on it, in place of that of the document', [], [{ key: [] }]],
    ['an empty requirement', [{ key: [] }, {}]],
    ['MPP as its security scheme', [{ mpp: [] }]],
    ['x402 as its security scheme', [{ v1: [] }]],
    ['x402 version 2 by reference, on the document', undefined, [{ v2: [] }]],
    ['a payment in place of a sign-in', [{ key: [] }, { mpp: [] }]],
  ])('asks an operation with %s', async (_name, security, root) => {
    expect(await secured(security, root)).toEqual({ asked: [...FILES, `${SITE}r`], leftOut: null });
  });

  it('asks the other operations of a document with one that needs a sign-in', async () => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': doc({ '/a': get({ security: [{ key: [] }] }), '/b': get() }), '/b': json(V1, { status: 402 }),
    });
    const { operations: found } = await readCharges(ctx);
    expect(asked).toEqual([...FILES, `${SITE}b`]);
    expect(found.map(({ answer, leftOut }) => [answer !== null, leftOut])).toEqual([[false, 'was not asked: it needs a sign-in'], [true, null]]);
  });

  it('reads the security of a document once for all its operations', async () => {
    const paths = Object.fromEntries(Array.from({ length: 5_000 }, (_, i) => [`/${i}`, get()]));
    const started = performance.now();
    const { leftOut } = await read({ '/openapi.json': doc(paths, { security: Array.from({ length: 50_000 }, () => ({ key: [] })) }) });
    expect(leftOut).toBe('GET /0 was not asked: it needs a sign-in');
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  const swagger = async (more: Record<string, unknown>, item: Record<string, unknown> = {}) => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': json({ swagger: '2.0', paths: { '/r': get(item) }, ...more }) });
    const { leftOut } = await readCharges(ctx);
    return { leftOut, last: asked.at(-1) };
  };

  it.each<[Record<string, unknown>, Record<string, unknown>, string]>([
    [{}, {}, 'r'], [{ basePath: '/v1/' }, {}, 'v1/r'], [{ host: 'a.test', basePath: '/v1', schemes: ['http', 'https'] }, {}, 'v1/r'],
    [{ schemes: ['http'] }, { schemes: ['https'] }, 'r'], [{ schemes: [] }, {}, 'r'], [{ schemes: ['ws'] }, { schemes: [1, 'https'] }, 'r'],
  ])('asks at the address of a Swagger 2 document with %o', async (more, item, at) => {
    expect(await swagger(more, item)).toEqual({ leftOut: null, last: SITE + at });
  });

  it('reads the security of a Swagger 2 document', async () => {
    const more = (name: string) => ({ securityDefinitions: { s: { type: 'apiKey', in: 'header', name } }, security: [{ s: [] }] });
    expect(await swagger(more('X-PAYMENT'))).toEqual({ leftOut: null, last: `${SITE}r` });
    expect(await swagger(more('X-Key'))).toEqual({ leftOut: 'GET /r was not asked: it needs a sign-in', last: `${SITE}openapi.json` });
  });

  it.each<[Record<string, unknown>, string]>([
    [{ host: 'api.a.test' }, 'its server is not on https://a.test'],
    [{ host: 'a.test:6379' }, 'its server is not on https://a.test'],
    [{ schemes: ['http'] }, 'its server is not on https://a.test'],
    [{ schemes: [1, 'ws', 'http'] }, 'its server is not on https://a.test'],
    [{ schemes: ['ws'] }, 'the address of its server cannot be read'],
    [{ schemes: [{ toString: 1, valueOf: 1 }] }, 'the address of its server cannot be read'],
    [{ schemes: [1] }, 'the address of its server cannot be read'],
    [{ host: 5 }, 'the address of its server cannot be read'],
    [{ basePath: 5 }, 'the address of its server cannot be read'],
    [{ basePath: '/cart' }, 'its address holds "cart", and asking it could change something'],
  ])('asks nothing of a Swagger 2 document with %o', async (more, why) => {
    expect(await swagger(more)).toEqual({ leftOut: `GET /r was not asked: ${why}`, last: `${SITE}openapi.json` });
  });

  it('judges the first server, and sends no user name of it', async () => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ '/r': get() }, { servers: [{ url: 'https://u:p@a.test/' }] }) });
    await readCharges(ctx);
    expect(asked.at(-1)).toBe(`${SITE}r`);
  });

  it('asks no relative operation of a document that was moved to another host', async () => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': { to: 'https://www.a.test/openapi.json' }, 'https://www.a.test/openapi.json': doc({ '/r': get() }),
    });
    expect((await readCharges(ctx)).leftOut).toContain('its server is not on https://a.test');
    expect(asked.at(-1)).toBe('https://www.a.test/openapi.json');
  });

  const ACP = json({ protocol: { name: 'acp' }, api_base_url: 'https://www.a.test/agentic/' });
  const UCP = json({ ucp: { version: '2026-04-08', services: {
    'dev.ucp.shopping': [{ rest: { endpoint: '/ucp/v1' }, mcp: { endpoint: 7 } }, { endpoint: 'https://[' }],
  } } });

  it.each(['/agentic', '/agentic/items', '/ucp/v1/items', '/Agentic/items', '/%61gentic/items', '/ucp//v1/items'])('does not ask %s, under an API address', async (path) => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': doc({ [path]: get() }), '/.well-known/acp.json': ACP, '/.well-known/ucp': UCP,
    });
    const { leftOut } = await readCharges(ctx);   // no other check has asked for the files
    expect(asked).not.toContain(new URL(path, SITE).href);
    expect(leftOut).toBe(`GET ${path} was not asked: it is under an API address of the ACP or UCP file`);
  });

  it('asks what only looks like an address under an API address', async () => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': doc({ '/agentic-news': get(), '/ucp': get() }),
      '/.well-known/acp.json': ACP, '/.well-known/ucp': UCP,
    });
    expect((await readCharges(ctx)).leftOut).toBeNull();
    expect(asked).toEqual(expect.arrayContaining([`${SITE}agentic-news`, `${SITE}ucp`]));
  });

  it('asks nothing under an API address that is the root, and passes over one that cannot be decoded', async () => {
    const files = (base: string) => ({
      '/': { body: '' }, '/openapi.json': doc({ '/r': get() }), '/.well-known/acp.json': json({ protocol: {}, api_base_url: base }),
    });
    expect((await read(files(SITE))).leftOut).toContain('under an API address');
    expect((await read(files('/%zz'))).leftOut).toBeNull();
  });

  it('holds many operations against many API addresses in linear time', async () => {
    const paths = Object.fromEntries(Array.from({ length: 5_000 }, (_, i) => [`/v1/${i}`, get()]));
    const endpoints = Array.from({ length: 99 }, (_, i) => ({ endpoint: `/${i}/${'a'.repeat(20_000)}` }));
    const started = performance.now();
    const { leftOut } = await read({
      '/openapi.json': doc(paths), '/.well-known/ucp': json({ ucp: { all: [...endpoints, { endpoint: '/v1' }] } }),
    });
    expect(leftOut).toContain('under an API address');
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('asks for the ACP and UCP files only when an operation can be asked', async () => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ '/agentic': get(), '/r': get() }) });
    await readCharges(ctx);
    expect(asked).toEqual([...FILES, `${SITE}agentic`, `${SITE}r`]);
    const refused = context({ '/': { body: '' }, '/openapi.json': doc({ '/orders': get(), '/r': { post: { 'x-payment-info': PAID } } }) });
    await readCharges(refused.ctx);
    expect(refused.asked).toEqual([SITE, `${SITE}openapi.json`]);
  });

  it.each<[string, Canned]>([
    ['/.well-known/acp.json', { status: 503 }], ['/.well-known/ucp', { status: 403 }], ['/.well-known/ucp', { body: '{"ucp":' }],
    ['/.well-known/ucp', json({ ucp: { all: Array.from({ length: 101 }, (_, i) => ({ endpoint: `/e${i}` })) } })],
  ])('asks no operation when %s may name it and cannot be read: %o', async (path, answer) => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ '/r': get() }), [path]: answer });
    const { leftOut, unread } = await readCharges(ctx);
    expect(asked).not.toContain(`${SITE}r`);
    expect(leftOut).toBe('GET /r was not asked: the ACP or UCP file, which may name it as an API address, could not be read in full');
    expect(unread).toBeNull();
  });
});
