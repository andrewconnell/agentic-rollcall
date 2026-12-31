import { describe, expect, it } from 'vitest';
import {
  acpServices, ap2Extensions, hasAp2Mandate, NO_STORE, onSite, publishedJson, readAcp, readAgentCard, readUcp,
  storeSigns, ucpCapabilities,
} from '../../src/own/commerce.ts';
import { context, HUGE, SITE, type Answer, type Canned } from '../rules/context.ts';

const any = () => true;
const json = (value: unknown, over: Answer = {}): Answer => ({
  body: JSON.stringify(value), type: 'application/json', ...over,
});
const html = (body: string): Answer => ({ body: `<!doctype html><html><body>${body}</body></html>`, type: 'text/html' });
const ld = (value: object) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...value })}</script>`;
const PRODUCT = ld({ '@type': 'Product', offers: { '@type': 'Offer', price: '1' } });
const CART = '<a href="/cart">Cart</a>';
const published = (answer: Canned, isKind = any as (json: Record<string, unknown>) => boolean) =>
  publishedJson(context({ '/f.json': answer }).ctx, '/f.json', isKind);
const signs = (files: Record<string, Canned>, pages: string[] = [SITE]) => storeSigns(context(files, pages).ctx);
const store = async (body: string, url = '/p') => signs({ [url]: html(body) }, [new URL(url, SITE).href]);

describe('publishedJson', () => {
  it('gives the object of a file that is of the kind, byte order mark and all', async () => {
    const found = await published({ body: '\uFEFF{"a":1}', type: 'application/json' });
    expect(found).toMatchObject({ url: `${SITE}f.json`, json: { a: 1 } });
    expect('response' in found && found.response.status).toBe(200);
  });

  it.each<[string, Answer, string, boolean, boolean?]>([
    ['a missing file', { status: 404 }, 'answered 404', false],
    ['an empty file', { body: '' }, 'is not valid JSON', false],
    ['a 401', { status: 401 }, 'answered 401', true],
    ['a 403 with a JSON body', json({ a: 1 }, { status: 403 }), 'answered 403', true],
    ['a web page', html('hi'), 'is HTML, not a JSON file', false],
    ['text', { body: 'hello' }, 'is not valid JSON', false],
    ['a broken object of the JSON type', { body: ' {"a":', type: 'application/problem+json' }, 'is not valid JSON', true, true],
    ['a broken object with an end', { body: '{"a":}\n' }, 'is not valid JSON', true, true],
    ['a text that opens as an object does', { body: '{{ title }} not found' }, 'is not valid JSON', true],
    ['a broken list', { body: '[1,' }, 'is not valid JSON', false],
    ['a list', json([1]), 'is JSON, but not of this kind', false],
    ['a number', json(1), 'is JSON, but not of this kind', false],
  ])('says why %s is none', async (_name, answer, none, unsure, broken = false) => {
    expect(await published(answer)).toEqual({
      url: `${SITE}f.json`, none, unsure, broken,
    });
  });

  it('takes one JSON body for every address for none of any kind', async () => {
    const same = () => json({ message: 'ok' });
    const { ctx } = context({ '/.well-known/acp.json': same, '/.well-known/ucp': same, '/.well-known/agent-card.json': same, '/.well-known/agent.json': same });
    for (const found of [await readAcp(ctx), await readUcp(ctx), await readAgentCard(ctx)]) {
      expect(found).toMatchObject({ none: 'is JSON, but not of this kind', unsure: false });
    }
  });

  it.each([[{ status: 500 }], [{ status: 429 }], [HUGE], [new Error('boom')]])('throws for %o', async (answer) => {
    await expect(published(answer as Canned)).rejects.toThrow();
  });
});

describe('the readers', () => {
  const acp = (value: unknown) => readAcp(context({ '/.well-known/acp.json': json(value) }).ctx);
  it.each([
    [{ protocol: { name: 'ACP' } }],
    [{ protocol: {} }],
    [{ api_base_url: 'https://a.test/api', capabilities: {} }],
  ])('takes %o for ACP discovery', async (value) => {
    expect(await acp(value)).toHaveProperty('json');
  });

  it.each([[{ ok: true }], [{ protocol: 'acp' }], [{ api_base_url: 'x' }], [{ capabilities: {} }]])(
    'does not take %o for ACP discovery', async (value) => {
      expect(await acp(value)).toHaveProperty('none');
    });

  it.each([
    [{ ucp: { version: '2026-01-23' } }, true], [{ ucp: { services: {} } }, true], [{ ucp: {} }, true], [{ ucp: 'x' }, false],
  ])('reads a UCP profile of %o', async (value, yes) => {
    const found = await readUcp(context({ '/.well-known/ucp': json(value) }).ctx);
    expect('json' in found).toBe(yes);
  });

  const CARD = { name: 'A', skills: [] };
  it('asks only the newer path for an agent card that is there', async () => {
    const { ctx, asked } = context({ '/.well-known/agent-card.json': json(CARD) });
    expect(await readAgentCard(ctx)).toMatchObject({ url: `${SITE}.well-known/agent-card.json`, json: CARD });
    expect(asked).toHaveLength(1);
  });

  it('asks the older path when the newer one has no card', async () => {
    const { ctx, asked } = context({ '/.well-known/agent.json': json({ name: 'A', capabilities: {} }) });
    expect(await readAgentCard(ctx)).toMatchObject({ url: `${SITE}.well-known/agent.json` });
    expect(asked).toHaveLength(2);
  });

  it('gives the first answer when neither is a card', async () => {
    const { ctx } = context({ '/.well-known/agent-card.json': { status: 403 }, '/.well-known/agent.json': json({ name: 'A' }) });
    expect(await readAgentCard(ctx)).toMatchObject({ url: `${SITE}.well-known/agent-card.json`, none: 'answered 403', unsure: true });
  });

  it('does not take a card without a name', async () => {
    const found = await readAgentCard(context({ '/.well-known/agent-card.json': json({ skills: [] }) }).ctx);
    expect(found).toHaveProperty('none');
  });

  it('reads the services of ACP as strings only', () => {
    expect(acpServices({ capabilities: { services: ['checkout', 1, 'orders'] } })).toEqual(['checkout', 'orders']);
    expect(acpServices({ capabilities: { services: 'checkout' } })).toEqual([]);
    expect(acpServices({})).toEqual([]);
  });

  it('reads the capabilities of UCP in both shapes', () => {
    expect(ucpCapabilities({ ucp: { capabilities: { 'dev.ucp.a': [], 'dev.ucp.b': [] } } })).toEqual(['dev.ucp.a', 'dev.ucp.b']);
    expect(ucpCapabilities({ ucp: { capabilities: [{ name: 'dev.ucp.a' }, 'x', { name: 2 }] } })).toEqual(['dev.ucp.a']);
    expect(ucpCapabilities({ ucp: { capabilities: 'dev.ucp.a' } })).toEqual([]);
    expect(ucpCapabilities({ ucp: 'x' })).toEqual([]);
  });

  it('takes a capability named ap2_mandate under any namespace', () => {
    expect(hasAp2Mandate({ ucp: { capabilities: { 'dev.ucp.common.payment.ap2_mandate': [] } } })).toBe(true);
    expect(hasAp2Mandate({ ucp: { capabilities: [{ name: 'dev.ucp.shopping.ap2_mandate' }] } })).toBe(true);
    expect(hasAp2Mandate({ ucp: { capabilities: { 'dev.ucp.ap2_mandate_x': [] } } })).toBe(false);
  });
});

describe('ap2Extensions', () => {
  const card = (extension: unknown) => ({ capabilities: { extensions: [extension] } });
  it.each([
    'https://github.com/google-agentic-commerce/ap2/tree/v0.1',
    'https://github.com/google-agentic-commerce/ap2/v1',
    'https://github.com/Google-Agentic-Commerce/AP2/v1',
    'https://github.com/google-agentic-commerce/ap2',
    'https://ap2-protocol.org/ext',
  ])('takes %s', (uri) => {
    expect(ap2Extensions(card({ uri }))).toEqual([{ uri, roles: null, broken: false }]);
    expect(ap2Extensions(card(uri))).toEqual([{ uri, roles: null, broken: false }]);
  });

  it.each([
    'https://github.com/google-agentic-commerce/ap2-tools', 'https://example.com/ap2', 'not a url',
    'ftp://ap2-protocol.org/', 'https://github.com/x/google-agentic-commerce/ap2',
  ])('leaves %s', (uri) => expect(ap2Extensions(card({ uri }))).toEqual([]));

  it('reads the roles, and ignores what is no entry', () => {
    const uri = 'https://ap2-protocol.org/';
    expect(ap2Extensions({ capabilities: { extensions: [1, { uri: 2 }, { uri, params: { roles: ['merchant', 3] } }] } }))
      .toEqual([{ uri, roles: ['merchant'], broken: false }]);
    expect(ap2Extensions(card({ uri, params: { roles: 'merchant' } }))).toEqual([{ uri, roles: null, broken: true }]);
    expect(ap2Extensions(card({ uri, params: { roles: [] } }))).toEqual([{ uri, roles: [], broken: true }]);
    expect(ap2Extensions(card({ uri, params: { roles: null } }))).toEqual([{ uri, roles: null, broken: false }]);
    expect(ap2Extensions({ capabilities: { extensions: [uri, { uri, params: { roles: 'x' } }] } }).map(({ broken }) => broken))
      .toEqual([false, true]);
    expect(ap2Extensions({ capabilities: { extensions: {} } })).toEqual([]);
    expect(ap2Extensions({})).toEqual([]);
  });
});

describe('onSite', () => {
  it.each([
    ['https://a.test/x', 'https://a.test/'], ['http://www.a.test/', 'https://a.test/'], ['https://a.test/', 'https://www.a.test/'],
    ['https://shop.a.test/', 'https://www.a.test/'],
  ])('takes %s for %s', (url, site) => expect(onSite(new URL(url), site)).toBe(true));
  it.each(['https://evil-a.test/', 'https://a.test.evil.example/', 'mailto:me@a.test', 'https://test/'])(
    'leaves %s', (url) => expect(onSite(new URL(url), SITE)).toBe(false));
});

describe('storeSigns', () => {
  const PRODUCTS: Array<[string, string]> = [
    ['JSON-LD Product with offers', PRODUCT],
    ['JSON-LD ProductGroup with variants', ld({ '@type': 'ProductGroup', hasVariant: [{ '@type': 'Product' }] })],
    ['JSON-LD ProductModel', ld({ '@type': 'ProductModel', offers: { '@id': '#o' } })],
    ['JSON-LD IndividualProduct', ld({ '@type': 'IndividualProduct', offers: [{}] })],
    ['microdata', '<div itemscope itemtype="https://schema.org/Product"><div itemtype="https://schema.org/AggregateOffer"></div></div>'],
    ['the markup', '<meta property="og:type" content="product"><meta property="product:price:amount" content="9">'],
    ['the markup of Open Graph', '<meta property="og:type" content="product"><meta name="og:price:amount" content="9">'],
  ];
  const CARTS: Array<[string, string]> = [
    ['a form', '<form action="/shop/Cart/add"><input></form>'],
    ['a cart.php form', '<form action="/cart.php?a=add"></form>'],
    ['a basket form', '<form action="https://www.a.test/basket"></form>'],
    ['a bag link that says so', '<a href="/bag">Shopping bag (0)</a>'],
    ['a basket link with a label', '<a href="/en/basket.html" aria-label="View your basket"><svg></svg></a>'],
    ['a name', '<input type="hidden" name="add-to-cart" value="1">'],
    ['a link', CART],
    ['a link with an ending', '<a href="/de/Warenkorb.html">x</a>'],
    ['a button', '<form><button>  Add to\n <span>Cart</span></button></form>'],
    ['a German button', '<form><button>In den Warenkorb</button></form>'],
    ['a Japanese button', '<form><button>カートに入れる</button></form>'],
    ['a button in a form of the site', '<form action="/x"><button>Add to bag</button></form>'],
    ['a button in a script form', '<form action="javascript:void(0)"><button>Add to cart</button></form>'],
    ['a button in an element named like an object key', '<form><constructor><button>Add to cart</button></constructor></form>'],
    ['a hidden drawer', '<div hidden><a href="/cart">x</a></div>'],
    ['a shop segment', '<a href="/shop/basket">x</a>'],
    ['a language and a store segment', '<a href="/en-gb/store/cart.php">x</a>'],
    ['a button in a link inside a form of the site', '<form action="/x"><a href="/y"><button>Add to cart</button></a></form>'],
  ];

  it.each(PRODUCTS)('takes %s with a cart', async (_name, product) => {
    expect(await store(product + CART)).toBe(`a product with an offer on ${SITE}p, a cart on ${SITE}p`);
  });

  it.each(CARTS)('takes %s with a product', async (_name, cart) => {
    expect(await store(PRODUCT + cart)).not.toBeNull();
  });

  it('takes the two signs from two pages', async () => {
    const files = { '/': html(CART), '/p': html(PRODUCT) };
    expect(await signs(files, [SITE, `${SITE}p`])).toBe(`a product with an offer on ${SITE}p, a cart on ${SITE}`);
  });

  it.each([
    ['a product alone', PRODUCT],
    ['a cart on a subdomain', PRODUCT + '<a href="https://shop.a.test/cart">Cart</a><form action="https://shop.a.test/cart"><button>Add to cart</button></form>'],
    ['a button of a script alone', PRODUCT + '<a href="/y">y</a><button>Add to cart</button>'],
    ['a page about bags', PRODUCT + '<a href="/bag">Our tote</a><a href="/basket">Basket weaving</a><a href="/bag"><img></a>'],
    ['og:type without a price', '<meta property="og:type" content="product"><meta charset="utf-8"><meta property="og:price:amount"><meta property="product:price:amount" content=" ">' + CART],
    ['software beside a product', ld({ '@type': 'SoftwareApplication' }) + PRODUCT + CART],
    ['a cart alone', CART + '<form action="/cart"></form><button>Add to cart</button>'],
    ['a product without an offer', ld({ '@type': 'Product', offers: [] }) + CART],
    ['microdata without an offer', '<div itemtype="https://schema.org/Product"></div>' + CART],
    ['a review blog that links to another cart', PRODUCT + '<a href="https://shop.example/cart">Buy</a><a href="https://amazon.example/dp/1">Buy now</a>'],
    ['an affiliate add-to-cart form', PRODUCT + '<form action="https://amazon.example/gp/add"><input name="add-to-cart"><button>Add to cart</button></form>'],
    ['an affiliate button in a link', PRODUCT + '<a href="https://shop.example/p"><button>Add to cart</button></a>'],
    ['a pricing page', ld({ '@type': 'SoftwareApplication', offers: { '@type': 'Offer' } }) + ld({ '@type': 'Service', offers: {} }) + ld({ '@type': 'Offer' }) + '<a href="/checkout">Buy</a>'],
    ['software also typed as a product', ld({ '@type': ['Product', 'SoftwareApplication'], offers: {} }) + '<a href="/checkout">Buy</a>'],
    ['a docs address of four segments', PRODUCT + '<a href="/docs/api/v2/checkout">x</a>'],
    ['documentation about a checkout', PRODUCT + '<a href="/docs/checkout">x</a>'],
    ['a tag of a blog', PRODUCT + '<a href="/tag/bag">x</a><a href="/blog/basket">y</a>'],
    ['a pricing page with a Product and a checkout link', PRODUCT + '<a href="/checkout?plan=pro">Buy</a><a href="/de/checkout.html">x</a>'],
    ['software in microdata', '<div itemtype="https://schema.org/Product https://schema.org/SoftwareApplication"><div itemtype="https://schema.org/Offer"></div></div>' + CART],
    ['a service beside a product in microdata', '<div itemtype="https://schema.org/Product"></div><div itemtype="https://schema.org/Service"></div><div itemtype="https://schema.org/Offer"></div>' + CART],
    ['software marked as a product by og:type', '<meta property="og:type" content="product">' + ld({ '@type': 'SoftwareApplication' }) + CART],
    ['software priced in the markup', '<meta property="product:price:amount" content="9"><div itemtype="https://schema.org/WebApplication"></div>' + CART],
    ['topic slugs', PRODUCT + '<a href="/gear/bag">a</a><a href="/recipes/panier">b</a><a href="/de/blog/cesta">c</a><a href="/products/cart">d</a><a href="/en/x/basket">e</a>'],
    ['a redirect link around the button', PRODUCT + '<a href="/go/widget"><button>Add to cart</button></a><a href="#"><span><button name="add-to-cart">x</button></span></a>'],
    ['links to the home page and the shop', PRODUCT + '<a href="/">a</a><a href="/shop">b</a><a href="/de">c</a>'],
    ['a donation page', ld({ '@type': 'WebPage' }) + '<form action="/donate"><button>Donate</button></form><a href="/checkout">x</a>'],
    ['a menu', ld({ '@type': 'Menu' }) + '<a href="/order">Order</a>'],
    ['a longer button text', PRODUCT + '<button>Add to cartoon list</button>'],
    ['an address that cannot be read', PRODUCT + '<a href="https://[">x</a><form action="https://["></form><form><button>x</button></form>'],
  ])('takes %s for no store', async (_name, body) => {
    expect(await store(body)).toBeNull();
  });

  it('reads at most 50 of the pages, spread over them', async () => {
    const pages = Array.from({ length: 101 }, (_, i) => `${SITE}p${i}`);
    const files = Object.fromEntries(pages.map((url) => [url, html('x')]));
    const { ctx, asked } = context({ '/': html('x'), ...files }, pages);
    expect(await storeSigns(ctx)).toBeNull();
    expect(asked).toEqual([SITE, ...Array.from({ length: 50 }, (_, i) => `${SITE}p${Math.floor(i * 101 / 50)}`)]);
  });

  it('finds a sign on the last of 51 pages only when it is among those read', async () => {
    const pages = Array.from({ length: 51 }, (_, i) => `${SITE}p${i}`);
    const files = Object.fromEntries(pages.map((url) => [url, html(CART)]));
    const { ctx, asked } = context({ '/': html(CART), ...files, '/p50': html(PRODUCT) }, pages);
    expect(await storeSigns(ctx)).toBeNull();   // index 50 is the one of 51 that is left out
    expect(asked).not.toContain(`${SITE}p50`);
    expect(asked).toContain(`${SITE}p49`);
  });

  it('does not count a page that redirects to a subdomain', async () => {
    expect(await signs({ '/': { to: 'https://shop.a.test/' }, 'https://shop.a.test/': html(PRODUCT + CART) })).toBeNull();
    expect(await signs({ '/': { to: 'https://www.a.test/' }, 'https://www.a.test/': html(PRODUCT + CART) })).not.toBeNull();
  });

  it('stops once both signs are found, and reads the home page once', async () => {
    const { ctx, asked } = context({ '/': html(PRODUCT + CART), '/p': html('x') }, [SITE, `${SITE}p`]);
    await storeSigns(ctx);
    await storeSigns(ctx);
    expect(asked).toEqual([SITE]);
  });

  it('throws the first reason when no page could be read', async () => {
    await expect(signs({ '/': { status: 503 }, '/p': new Error('boom') }, [SITE, `${SITE}p`])).rejects.toThrow('answered 503');
    await expect(signs({ '/': new Error('boom') })).rejects.toThrow('boom');
  });

  it('gives null when pages answer with no page to read', async () => {
    const pdf = { body: '%PDF', type: 'application/pdf' };
    expect(await signs({ '/': pdf, '/p': { status: 404 }, '/h': HUGE, '/o': { to: 'https://other.example/' }, 'https://other.example/': html(PRODUCT + CART) },
      [SITE, `${SITE}p`, `${SITE}h`, `${SITE}o`])).toBeNull();
  });

  it('judges what it could read though another page failed', async () => {
    expect(await signs({ '/': html('x'), '/p': { status: 500 } }, [SITE, `${SITE}p`])).toBeNull();
  });

  it('has a reason for a skip', () => {
    expect(NO_STORE).toBe('no sign of a store: that takes a product with an offer and a cart on the scanned pages');
  });
});
