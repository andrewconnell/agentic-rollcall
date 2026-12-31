import { describe, expect, it } from 'vitest';
import { namesAct, refusalOf } from '../../src/own/safe-address.ts';

const AT = 'https://a.test';
const ACT = 'names an act, such as buying, signing in or changing something';
const twice = (text: string): string => encodeURIComponent(encodeURIComponent(text));

describe('refusalOf', () => {
  it.each([
    // the words themselves
    '/cart', '/basket', '/checkout', '/orders', '/buy', '/purchase', '/pay', '/charge', '/subscription', '/donate',
    '/book', '/reservations', '/refund', '/transfer', '/topup', '/withdraw', '/invoice', '/billing', '/renew',
    '/cancel', '/delete', '/remove', '/create', '/update', '/add', '/submit', '/send', '/register', '/signup',
    '/login', '/logout', '/auth', '/bag', '/new', '/bag/1', '/items/new',
    // other effects
    '/signin', '/signout', '/password/reset', '/revoke', '/confirm', '/verify', '/callback', '/trigger', '/run',
    '/jobs/run-now', '/jobs/runNow', '/start', '/stop', '/sync', '/export', '/download', '/cache/purge', '/approve',
    // mixed case, joined by signs, in camel case, run together, with a verb after a colon
    '/ChEcKoUt', '/check-out', '/sign_up', '/log.out', '/top-up', '/v1/addToCart', '/quickcheckoutnow', '/items:delete',
    '/items;do=delete', '/api/v2/log~out/now', '/log\tout', '/a\\logout',
    // encoded, up to three times
    '/%63art', '/%6C%6F%67%6F%75%74', '/c%61rt%2Fitems', `/${twice('a/logout')}`, '/%252563art', '/items%2Fnew', '/%ef%bd%83art',
    '/log%00out', '/items/%2561dd',
    // other languages
    '/warenkorb', '/kasse', '/bestellen', '/l%C3%B6schen', '/panier', '/achat', '/commande', '/s-abonner', '/carrito',
    '/comprar', '/pedido', '/pagar', '/c%C3%A1rrito', '/carrello', '/acquista', '/carrinho', '/winkelwagen', '/betalen', '/koszyk',
  ])('refuses %s, which names an act', (path) => {
    expect(refusalOf(`${AT}${path}`)).toBe(ACT);
  });

  it.each([
    ['/a?b=1', 'holds a query or a fragment'], ['/a?', 'holds a query or a fragment'], ['/a#b', 'holds a query or a fragment'],
    ['/a%3Fb=1', 'holds a query or a fragment'], ['/a%2523b', 'holds a query or a fragment'],
    ['/a/{id}', 'holds a path template'], ['/a/%7Bid%7D', 'holds a path template'], ['/a/:id', 'holds a path template'],
    ['/a/<id>', 'holds a path template'], ['/a/[id]', 'holds a path template'],
    ['/%25252563art', 'cannot be decoded in full'], ['/100%', 'cannot be decoded in full'], ['/%E0%A4%A', 'cannot be decoded in full'],
    ['/%D0%BA%D0%BE%D1%80%D0%B7%D0%B8%D0%BD%D0%B0', 'holds letters of another script'], ['/カート', 'holds letters of another script'],
    ['/c%D0%B0rt', 'holds letters of another script'],
    [`/${'a'.repeat(2_000)}`, 'is longer than 2000 characters'],
  ])('refuses %s', (path, why) => {
    expect(refusalOf(`${AT}${path}`)).toBe(why);
  });

  it('refuses what is no address', () => {
    expect(refusalOf('/a')).toBe('is no absolute address');
  });

  it.each([
    '', '/', '/items', '/v1/products', '/api/v2/status.json', '/bags', '/news', '/whats-new', '/health', '/caf%C3%A9s', '/weather/today',
    '/search', '/truncated', '/coordinates', '/logs/index', '/catalog/info', '/logout/../items', '/a%20b', '/rollcall-missing-page-check-7f3a9c',
  ])('allows %s', (path) => {
    expect(refusalOf(`${AT}${path}`)).toBeNull();
  });

  it('judges the path and not the host', () => {
    expect(refusalOf('https://orders.a.test/items')).toBeNull();
  });
});

describe('namesAct', () => {
  it.each(['deleteItem', 'items.cancel', 'runJob', 'job_run', 'x'.repeat(2_001), 'ка'])('refuses the name %s', (name) => {
    expect(namesAct(name)).toBe(true);
  });

  it.each(['', 'listItems', 'getStatus', 'truncate'])('allows the name %s', (name) => {
    expect(namesAct(name)).toBe(false);
  });
});
