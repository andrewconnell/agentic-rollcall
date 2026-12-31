import { describe, expect, it } from 'vitest';
import { plainPath, refusalByName, refusalOf, refusalOfFile, refusalOfHop, refusalOfLink, wordOfChange } from '../../src/own/refusal.ts';

const refusal = (address: string) => refusalOf(new URL(`https://a.test${address}`));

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

// what a review of the rule tried: encodings, other scripts, shapes, and words of several languages
const TRIED = [
  '/%63%41rt', '/%2563art', '/%25252563art', '/%c1%a3art', '/ca%00rt', '/x%2Fcart', '/x%5Ccart', '/x%5Cbag',
  '/x%5Cnew', '/%u0063art', '/ca%ADrt', '/ca%C2%ADrt', '/ca%E3%85%A4rt', '/％63art', '/c%CC%A7art', '/сart',
  '/сhесkоut', '/ｃｈｅｃｋｏｕｔ', '/𝐜𝐚𝐫𝐭', '/ⓒⓐⓡⓣ', '/ca\u200drt', '/ca\u2060rt', '/ⒸⒶⓇⓉ', '/cαrt', '/🄲🄰🅁🅃', '/ᴄᴀʀᴛ',
  '/réserver', '/re\u0301server', '/cart;x=1', '//cart', '/./cart', '/x/../cart', '/x/..;/cart', '/x\\cart', '/cart.',
  '/cart...', '/CaRt', '/c-a-r-t', '/check/out', '/sign/up', '/sign/in', '/log/out', '/log/in', '/top/up',
  '/bag;jsessionid=1', '/bag.do', '/bag.json', '/new.json', '/items/new;v=1', '/new-account', '/new-item', '/my-bag',
  '/bag/items', '/upgrade', '/downgrade', '/trial/start', '/join', '/enroll', '/apply', '/claim', '/mint', '/swap',
  '/stake', '/bid', '/tip', '/gift', '/rent', '/hire', '/acquire', '/settle', '/capture', '/void', '/vote', '/like',
  '/follow', '/publish', '/save', '/set', '/write', '/edit', '/modify', '/change', '/insert', '/destroy', '/drop',
  '/purge', '/clear', '/wipe', '/empty', '/revoke', '/approve', '/accept', '/reject', '/enable', '/disable',
  '/suspend', '/pause', '/stop', '/start', '/restart', '/run', '/execute', '/trigger', '/deploy', '/import',
  '/upload', '/session/end', '/signout', '/sign-out', '/log-off', '/password', '/verify', '/unlock', '/notify',
  '/message', '/ship', '/trolley', '/wishlist', '/opt-out', '/optin', '/newsletter/join', '/terminate', '/end',
  '/close', '/erase', '/replace', '/increment', '/generate', '/issue', '/ticket', '/sale', '/get-it-now',
  '/membership', '/plan/select', '/place-bid', '/fund', '/credit', '/debit', '/wire', '/remit', '/send', '/buchen',
  '/buchung', '/abschliessen', '/anmelden', '/loeschen', '/kuendigen', '/hinzufuegen', '/acheter', '/ajouter',
  '/payer', '/supprimer', '/panier', '/regler', '/inscription', '/pagar', '/anadir', '/suscribir', '/suscripcion',
  '/carro', '/tramitar', '/eliminar', '/cancelar', '/pagamento', '/paga', '/cassa', '/acquista', '/aggiungi',
  '/prenota', '/iscriviti', '/betalen', '/betaling', '/bestel', '/afrekenen', '/kopen', '/toevoegen', '/assinar',
  '/adicionar', '/encomenda', '/sacola', '/finalizar', '/caixa', '/koszyk', '/zamowienie', '/kosik', '/varukorg',
  '/kundvagn', '/kurv', '/kassa', '/ostoskori', '/sepet', '/корзина', '/カート', '/注文', '/购物车', '/장바구니', '/سلة',
];

// what the checks of the API behind an OpenAPI document must not ask
const OF_AN_API = [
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
  '/%63art', '/%6C%6F%67%6F%75%74', '/c%61rt%2Fitems', '/a%252Flogout', '/%252563art', '/items%2Fnew', '/%ef%bd%83art',
  '/log%00out', '/items/%2561dd',
  // other languages
  '/warenkorb', '/kasse', '/bestellen', '/l%C3%B6schen', '/panier', '/achat', '/commande', '/s-abonner', '/carrito',
  '/comprar', '/pedido', '/pagar', '/c%C3%A1rrito', '/carrello', '/acquista', '/carrinho', '/winkelwagen', '/betalen', '/koszyk',
  // a query, a template, and what cannot be read
  '/a?b=1', '/a?', '/a#b', '/a%3Fb=1', '/a%2523b', '/a/{id}', '/a/%7Bid%7D', '/a/:id', '/a/<id>', '/a/[id]', '/%25252563art',
  '/100%', '/%E0%A4%A', '/%D0%BA%D0%BE%D1%80%D0%B7%D0%B8%D0%BD%D0%B0', '/c%D0%B0rt', '/\u0345tems',
];

// words of a change, each on its own and within an address
const CHANGES = [
  'clear', 'disable', 'enable', 'lock', 'unlock', 'reboot', 'kill', 'wipe', 'drop', 'deploy',
  'rollback', 'restore', 'archive', 'redeem', 'toggle', 'vote', 'apply', 'accept', 'reject', 'invite',
  'notify', 'save', 'edit', 'set', 'import', 'upload', 'rotate', 'refresh', 'reindex', 'process',
  'generate', 'empty', 'close', 'leave', 'ajouter', 'anadir', 'hinzufuegen', 'entfernen', 'rimuovi', 'toevoegen',
  'koop',
];

const ASKED = [
  '/', '/report', '/reports/2026', '/v1/data', '/weather/today', '/api/quote', '/news', '/newest', '/baggage', '/search',
  '/current/weather', '/datasets', '/multiple', '/premium-article', '/%72eport', '/v1.2/market_data', '/trends', '/legend', '/planets', '/likelihood',
  '', '/items', '/v1/products', '/api/v2/status.json', '/bags', '/health', '/truncated', '/coordinates', '/logs/index',
  '/catalog/info', '/settings', '/account/setting', '/likes', '/processes', '/blocks', '/skills', '/clocks', '/logout/../items', '/a%20b', '/rollcall-missing-page-check-7f3a9c',
  // a guard and no guarantee: what is disguised passes
  '/check0ut', '/c4rt', '/c/art', '/Y2hlY2tvdXQ=',
];

describe('refusalOf', () => {
  it('is tested on enough addresses to guard the rule', () => {
    expect(new Set(NEVER).size).toBeGreaterThanOrEqual(40);
    expect(new Set(ASKED).size).toBeGreaterThanOrEqual(10);
  });

  it.each(NEVER)('refuses %s', (address) => expect(refusal(address)).not.toBeNull());

  it.each(TRIED)('refuses %s, which a review tried', (address) => expect(refusal(address)).not.toBeNull());

  it.each(OF_AN_API)('refuses %s, for the checks of an API', (address) => expect(refusal(address)).not.toBeNull());

  it.each(CHANGES)('refuses the word %s, alone and beside others', (word) => {
    const capital = `${word[0]!.toUpperCase()}${word.slice(1)}`;
    for (const address of [`/${word}`, `/items/${word}-all`, `/v1/my_${word}`, `/item${capital}`, `/items:${word}`]) {
      expect(refusal(address), address).not.toBeNull();
    }
    expect(wordOfChange(`item${capital}`)).not.toBeNull();
  });

  it.each(ASKED)('allows %s', (address) => expect(refusal(address)).toBeNull());

  it.each([
    ['/r?x=1', 'its address holds a query or a fragment'],
    ['/r%', 'its address cannot be decoded'],
    ['/r/{id}', 'its address holds a path template'],
    ['/check-out', 'its address holds "checkout", and asking it could change something'],
    ['/caf%C3%A9', 'its address holds a character outside ASCII'],
    ['/check/out', 'its address holds "checkout", and asking it could change something'],
    ['/myBag', 'its address holds "bag", and asking it could change something'],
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

describe('wordOfChange', () => {
  it.each([
    ['cancelSubscription', 'cancel'], ['Ajouté au panier', 'ajout'], ['Start a session', 'start'], ['getReport', null],
    ['Today in weather', null], ['Check out the items', 'check out'], ['Sign up', 'sign up'], ['signIn', 'sign in'],
    ['Get the catalog index', null], ['setAPIKey', 'set'], ['APISetKey', 'set'], ['Rental of a car', 'rent'], ['Tip the band', 'tip'],
    ['placeBid', 'bid'], ['Edits a note', 'edit'], ['Reset it', 'reset'], ['my_bag', 'bag'],
    ['Get the current weather', null], ['getCurrentWeather', null], ['Current market prices', null],
    ['Returns the current time', null], ['Get service status', null], ['Browse the site statistics', null],
    ['List datasets', null], ['listDatasets', null],
  ])('reads %s', (text, word) => expect(wordOfChange(text)).toBe(word));
});

describe('refusalByName', () => {
  it.each([
    [{ operationId: 'deleteItem' }, 'its operationId holds "delete", and asking it could change something'],
    [{ operationId: 'items.cancel', summary: 'x' }, 'its operationId holds "cancel", and asking it could change something'],
    [{ operationId: 'job_run' }, 'its operationId holds "run", and asking it could change something'],
    [{ operationId: 'list', summary: 'Starts a session' }, 'its summary holds "start", and asking it could change something'],
    [{ summary: 'Deletes an item' }, 'its summary holds "delete", and asking it could change something'],
    [{ summary: '**Rejects** an item' }, 'its summary holds "reject", and asking it could change something'],
    [{ summary: 'Closes the door' }, 'its summary holds "close", and asking it could change something'],
    [{ summary: 'Processes the queue' }, 'its summary holds "process", and asking it could change something'],
    [{ summary: 'Applies a filter' }, 'its summary holds "apply", and asking it could change something'],
    [{ summary: 'Lists closes and drops' }, null], [{ summary: '...' }, null], [{ summary: 'News of the day' }, null],
    [{ operationId: '\u03b9tems' }, 'its operationId holds letters that are not Latin'],
    [{ operationId: 'ка' }, 'its operationId holds letters that are not Latin'],
    [{ operationId: 'x'.repeat(2_001) }, 'its operationId is longer than 2000 characters'],
    [{ operationId: 'a', summary: 'x'.repeat(2_001) }, 'its summary is longer than 2000 characters'],
    [{ operationId: 'listItems', summary: 'Возвращает список' }, null], [{ operationId: 'getStatus' }, null],
    [{ operationId: 'truncate', summary: 1 }, null], [{}, null],
  ])('reads %o', (value, why) => expect(refusalByName(value)).toBe(why));
});

describe('refusalOfFile', () => {
  const file = (address: string) => refusalOfFile(new URL(address, 'https://b.test'));

  it.each(['/api/spec', '/spec?format=json&v=3', '/spec#/cart', '/spec?', '/spec?a=ca&b=rt', '//docs/spec'])('allows %s', (address) => {
    expect(file(address)).toBeNull();
  });

  it.each([
    ['/cart', 'its address holds "cart", and asking it could change something'],
    ['/spec?action=add-to-cart', 'its query holds "add", and asking it could change something'],
    ['/spec?do=de%256Cete', 'its query holds "delete", and asking it could change something'],
    ['/spec?do=check-out', 'its query holds "checkout", and asking it could change something'],
    ['/spec?a=%zz', 'its query cannot be decoded'],
    [`/spec?${'a'.repeat(2_000)}`, 'its address is longer than 2000 characters'],
  ])('refuses %s', (address, why) => expect(file(address)).toBe(why));
});

describe('refusalOfFile, for the names of known files', () => {
  const file = (address: string) => refusalOfFile(new URL(address, 'https://b.test'), (name) => name.endsWith('openapi.json'));

  it.each(['/docs/openapi.json', '/v1/openapi.json?v=3', '/docs/cancel-openapi.json'])('allows %s', (address) => expect(file(address)).toBeNull());

  it.each(['/openapi.json?action=logout', '/openapi.json/logout', '/logout%2fopenapi.json', '/cart/spec.json', '/cart/add/openapi.json', '/cart/add;v=openapi.json/x'])('refuses %s', (address) => {
    expect(file(address)).toContain('and asking it could change something');
  });
});

describe('refusalOfHop', () => {
  const hop = (address: string) => refusalOfHop(new URL(address, 'https://b.test'));

  it.each(['/sign-in', '/en/log_in', '/auth/start', '/saml2/sso', '/openid-connect/x', '/x?SAMLRequest=1', '/x?nonce=1', '/users/sign_up'])(
    'refuses a sign-in: %s', (address) => expect(hop(address)).toEqual({ why: 'it is a sign-in', signIn: true }));

  it.each(['/delete-account', '/activate', '/verify;x=1', '/payment.do', '/cart', '/log-out', '/x?action=logout', '/%zz'])(
    'refuses an act: %s', (address) => expect(hop(address)).toMatchObject({ signIn: false }));

  it.each([
    ['/account/log-out', 'logout'], ['/transfer?amount=5', 'transfer'], ['/?action=delete', 'delete'], ['/shoes?add-to-cart=5', 'addtocart'],
    ['/l%256Fgout', 'logout'], ['/x?a=%2Funsubscribe', 'unsubscribe'],
  ])('says which act: %s', (address, word) => {
    expect(hop(address)!.why).toBe(`its address holds "${word}", and asking it could change something`);
  });

  it('refuses what it cannot read', () => {
    for (const address of ['/%zz', '/a?b=%zz']) expect(hop(address)!.why).toBe('its address cannot be decoded');
    expect(hop(`/${'a'.repeat(2_000)}`)!.why).toBe('its address is longer than 2000 characters');
  });

  it.each(['/', '/docs/getting-started', '/en/', '/authors/ann', '/x?page=2', '/plans', '/docs/orders', '/pricing?ref=newsletter', '/über'])('allows %s', (address) => expect(hop(address)).toBeNull());
});

describe('refusalOfLink', () => {
  const link = (address: string) => refusalOfLink(new URL(address, 'https://b.test'));

  it.each([
    ['/logout', 'logout'], ['/delete-account', 'delete'], ['/verify-email', 'verify'], ['/account/delete', 'delete'], ['/log-out/', 'logout'], ['/logout.action', 'logout'],
    ['/sign_out', 'signout'], ['/deleteaccount', 'deleteaccount'], ['/logout;x=1', 'logout'], ['/remove.user', 'remove'], ['/confirm-email-now', 'confirm'],
    ['/%6Cogout', 'logout'], ['/logoff', 'logoff'], ['/sign-off', 'signoff'],
    ['/cart/add?id=1', 'cart'], ['/?add-to-cart=5', 'addtocart'], ['/transfer?amount=5', 'transfer'], ['/index.php?action=logout', 'logout'],
  ])('refuses %s', (address, word) => expect(link(address)).toBe(`its address holds "${word}", and asking it could change something`));

  it('refuses the parameters of a sign-in', () => {
    for (const query of ['client_id=1', 'SAMLRequest=x', 'token=1']) expect(link(`/x?${query}`)).toBe('it is a sign-in');
  });

  it.each(['/', '/docs/authorization', '/docs/delete-a-record', '/blog/how-to-verify-email', '/docs/auth', '/login', '/delete/x', '/verify-emails', '/removed',
    '/x?page=2', '/%zz', '/activate-windows', '/docs?version=2', '/a?utm_source=news', '/cart/add', '/docs/authorize'])('allows %s', (address) => expect(link(address)).toBeNull());
});

describe('plainPath', () => {
  it.each([
    ['/Agentic-API/%76%31/', '/agenticapi/v1'], ['//a///b', '/a/b'], ['/a;b=1\\c', '/a/b1/c'], ['/', ''], ['/%2525252525', null], ['/%zz', null],
  ])('reads %s', (path, plain) => expect(plainPath(path)).toBe(plain));
});
