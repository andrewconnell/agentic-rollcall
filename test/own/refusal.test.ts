import { describe, expect, it } from 'vitest';
import { plainPath, refusalOf, wordOfChange } from '../../src/own/refusal.ts';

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

const ASKED = [
  '/', '/report', '/reports/2026', '/v1/data', '/weather/today', '/api/quote', '/news', '/newest', '/baggage', '/search',
  '/current/weather', '/datasets', '/multiple', '/premium-article', '/%72eport', '/v1.2/market_data', '/trends', '/legend', '/planets', '/likelihood',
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

  it.each(ASKED)('allows %s', (address) => expect(refusal(address)).toBeNull());

  it.each([
    ['/r?x=1', 'its address holds a query or a fragment'],
    ['/r%', 'its address cannot be decoded'],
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

describe('plainPath', () => {
  it.each([
    ['/Agentic-API/%76%31/', '/agenticapi/v1'], ['//a///b', '/a/b'], ['/a;b=1\\c', '/a/b1/c'], ['/', ''], ['/%2525252525', null], ['/%zz', null],
  ])('reads %s', (path, plain) => expect(plainPath(path)).toBe(plain));
});
