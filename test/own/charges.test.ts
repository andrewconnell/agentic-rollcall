import { describe, expect, it } from 'vitest';
import { MOST_ASKED, paywallOf, readCharges } from '../../src/own/charges.ts';
import type { Fetched } from '../../src/own/fetcher.ts';
import { readAcp, readUcp } from '../../src/own/commerce.ts';
import { context, SITE, type Answer, type Canned } from '../rules/context.ts';

const json = (value: unknown, over: Answer = {}): Answer => ({ body: JSON.stringify(value), type: 'application/json', ...over });
const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');
const ACCEPT = { scheme: 'exact', network: 'base', payTo: '0x1', maxAmountRequired: '1' };
const V1 = { x402Version: 1, accepts: [ACCEPT] };
const V2 = { x402Version: 2, accepts: [{ scheme: 'exact', network: 'eip155:8453', payTo: '0x1', amount: '1' }] };

const wall = (body: string, headers: Record<string, string> = {}, status = 402): ReturnType<typeof paywallOf> => paywallOf({
  url: SITE, finalUrl: SITE, status, headers: new Headers(headers), body, bytes: 0, truncated: false, redirects: [],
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
    ['the server of the operation', { get: { 'x-payment-info': PAID, servers: [{ url: 'https://www.a.test/v3' }] }, servers: [{ url: '/v2' }] }, {}, 'https://www.a.test/v3/r'],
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
    await readCharges(ctx);
    expect(MOST_ASKED).toBe(5);
    expect(asked.slice(2)).toEqual([0, 1, 2, 3, 4].map((i) => `${SITE}r${i}`));
  });

  it('asks an operation that only declares a 402', async () => {
    const [found] = await operations({ '/d': { get: { responses: { 402: {} } } } }, { '/d': { status: 402 } });
    expect(found!.answer).toEqual({ url: `${SITE}d`, x402: null, mpp: false });
  });

  it('passes over an answer from another site', async () => {
    const [found] = await operations({ '/r': get() }, {
      '/r': { to: 'https://other.example/' }, 'https://other.example/': json(V1, { status: 402 }),
    });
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
  ])('does not ask GET %s, and says so', async (path) => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ [path]: get() }) });
    const { unread, leftOut, operations: found } = await readCharges(ctx);
    expect(asked).toEqual([SITE, `${SITE}openapi.json`]);
    expect(unread).toBeNull();
    expect(leftOut).toBe(`GET ${path} was not asked: its address names a cart, an order or a payment`);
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
    expect(leftOut).toBe('GET /r was not asked: its address names a cart, an order or a payment');
  });

  const ACP = json({ protocol: { name: 'acp' }, api_base_url: 'https://www.a.test/agentic/' });
  const UCP = json({ ucp: { version: '2026-04-08', services: {
    'dev.ucp.shopping': [{ rest: { endpoint: '/ucp/v1' }, mcp: { endpoint: 7 } }, { endpoint: 'https://[' }],
  } } });

  it.each(['/agentic', '/agentic/items', '/ucp/v1/items'])('does not ask %s, under an API address', async (path) => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': doc({ [path]: get() }), '/.well-known/acp.json': ACP, '/.well-known/ucp': UCP,
    });
    await Promise.all([readAcp(ctx), readUcp(ctx)]);
    const { leftOut } = await readCharges(ctx);
    expect(asked).not.toContain(new URL(path, SITE).href);
    expect(leftOut).toBe(`GET ${path} was not asked: it is under an API address of the ACP or UCP file`);
  });

  it('asks what only looks like an address under an API address', async () => {
    const { ctx, asked } = context({
      '/': { body: '' }, '/openapi.json': doc({ '/agentic-news': get(), '/ucp': get() }),
      '/.well-known/acp.json': ACP, '/.well-known/ucp': UCP,
    });
    await Promise.all([readAcp(ctx), readUcp(ctx)]);
    expect((await readCharges(ctx)).leftOut).toBeNull();
    expect(asked).toEqual(expect.arrayContaining([`${SITE}agentic-news`, `${SITE}ucp`]));
  });

  it('asks for no ACP or UCP file itself, and goes on when one could not be read', async () => {
    const { ctx, asked } = context({ '/': { body: '' }, '/openapi.json': doc({ '/agentic': get() }) });
    await readCharges(ctx);
    expect(asked).toEqual([SITE, `${SITE}openapi.json`, `${SITE}agentic`]);
    const failed = context({ '/': { body: '' }, '/openapi.json': doc({ '/r': get() }), '/.well-known/acp.json': { status: 503 } });
    await expect(readAcp(failed.ctx)).rejects.toThrow();
    expect((await readCharges(failed.ctx)).unread).toBeNull();
  });
});
