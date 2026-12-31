import { describe, expect, it } from 'vitest';
import { plainPath, refusalOf } from '../../src/own/refusal.ts';

const refusal = (address: string) => refusalOf(new URL(address, 'https://a.test'));

// The guard of the whole rule: no payment check asks an address of the first
// table. Take one away only when it is certain that asking it changes nothing.
const NEVER = [
  // a query or a fragment
  '/?add-to-cart=12', '/api?action=checkout', '/report?id=1', '/report?', '/report#checkout', '/report%3Fadd=1',
  // encoded, once and more, and what cannot be decoded
  '/%63heckout', '/api/%6Frder', '/ch%2565ckout', '/ch%252565ckout', '/%43%41%52%54', '/a%2Fcart', '/r%25252525', '/r%',
  '/r%ff', '/100%25',
  // written apart, together, in capitals
  '/check-out', '/check_out/start', '/checkOut', '/CHECKOUT', '/check.out', '/check%20out', '/check~out', '/c-a-r-t',
  '/addToBasket', '/basket-add', '/addtocart', '/api/Cart.php', '/cart;jsessionid=1', '/ca\trt', '/a\\cart', '/x/../cart',
  '/ｃａｒｔ', '/ca\u200Brt',
  // carts in other languages
  '/basket', '/shopping-bag', '/shopping-bag/add', '/bag', '/Bag.html', '/in-den-warenkorb', '/panier', '/carrito', '/cesta',
  '/carrello', '/winkelwagen', '/carrinho',
  // orders, payments and subscriptions
  '/order', '/v1/createOrder', '/place-order', '/bestellen', '/commande', '/pedido', '/ordine', '/kasse', '/caisse',
  '/buy-now', '/kaufen', '/achat', '/comprar', '/purchases', '/pay_invoice', '/prepay', '/bezahlen', '/paiement', '/pago',
  '/v1/autorecharge', '/subscriptions', '/subscription/new', '/subscription/cancel', '/unsubscribe', '/abonnement',
  '/donate', '/spend', '/booking', '/reservations', '/réserver', '/refund', '/transfer', '/top-up', '/withdraw', '/deposit',
  '/invoice', '/billing', '/renew', '/redeem',
  // what changes something else, or signs in or out
  '/items/new', '/new.php', '/cancel', '/delete', '/remove', '/create', '/update', '/add', '/submit', '/send', '/confirm',
  '/activate', '/reset', '/register', '/sign-up', '/sign-in', '/log-in', '/logout', '/oauth/token',
  // too long to be an operation
  `/${'a'.repeat(3_000)}`,
];

const ASKED = [
  '/', '/report', '/reports/2026', '/v1/data', '/weather/today', '/api/quote', '/news', '/newest', '/baggage', '/search',
  '/premium-article', '/caf%C3%A9', '/%72eport', '/天気', '/v1.2/market_data',
];

describe('refusalOf', () => {
  it('is tested on enough addresses to guard the rule', () => {
    expect(new Set(NEVER).size).toBeGreaterThanOrEqual(40);
    expect(new Set(ASKED).size).toBeGreaterThanOrEqual(10);
  });

  it.each(NEVER)('refuses %s', (address) => expect(refusal(address)).not.toBeNull());

  it.each(ASKED)('allows %s', (address) => expect(refusal(address)).toBeNull());

  it.each([
    ['/r?x=1', 'its address holds a query or a fragment'],
    ['/r%', 'its address cannot be decoded'],
    ['/check-out', 'its address holds "checkout", and asking it could change something'],
    ['/shop/bag.html', 'its address holds "bag", and asking it could change something'],
    [`/${'a'.repeat(3_000)}`, 'its address is longer than 2000 characters'],
  ])('says why it refuses %s', (address, why) => expect(refusal(address)).toBe(why));

  it('takes a long address in linear time', () => {
    const started = performance.now();
    for (const part of ['-', '%25', 'c/', '//']) {
      const url = new URL(`https://a.test/${part.repeat(300_000)}`);
      refusalOf(url);
      plainPath(url.pathname);
    };
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe('plainPath', () => {
  it.each([
    ['/Agentic-API/%76%31/', '/agenticapi/v1'], ['//a///b', '/a/b'], ['/', ''], ['/%2525252525', null], ['/%zz', null],
  ])('reads %s', (path, plain) => expect(plainPath(path)).toBe(plain));
});
