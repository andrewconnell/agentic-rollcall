// Which addresses the payment checks never ask. A document of the site names
// the operations, so the site could steer a request to an address that fills a
// cart, orders, pays or changes something, also by a plain GET. A word too many
// here only leaves an operation unjudged; one too few can cost a shop an order.

const MOST_LENGTH = 2_000;     // characters of an address
const MOST_DECODED = 3;        // times that an address can be encoded

// Part of a segment is enough, as in `createorder`. These also cover longer
// words: `pay` covers `payment`, `order` covers `reorder`, `abonn` `abonnement`.
const WORDS = [
  // a cart and a checkout
  'cart', 'basket', 'shoppingbag', 'warenkorb', 'panier', 'carrito', 'cesta', 'carrello', 'winkelwagen', 'carrinho',
  'checkout', 'kasse', 'caisse',
  // an order, a purchase and a payment
  'order', 'bestell', 'commande', 'pedido', 'ordine', 'buy', 'kauf', 'achat', 'compra', 'purchase',
  'pay', 'zahl', 'paiement', 'pago', 'charge', 'subscri', 'abonn', 'donat', 'spend', 'book', 'reserv', 'refund',
  'transfer', 'topup', 'withdraw', 'deposit', 'redeem', 'invoice', 'billing', 'renew',
  // another change
  'cancel', 'delete', 'remove', 'create', 'update', 'add', 'submit', 'send', 'confirm', 'activat', 'reset',
  // an account
  'register', 'signup', 'signin', 'login', 'logout', 'auth',
];
const ANY_WORD = new RegExp(WORDS.join('|'));
// words that are common within others, such as `news`: the whole segment, with or without an ending
const WHOLE = /(?:^|\/)(bag|new)(?:html?|php|aspx?|jsp)?(?=\/|$)/;

// without its percent-encoding, however often it was applied, or null
function decoded(path: string): string | null {
  let plain = path;
  try {
    for (let time = 0; time < MOST_DECODED && plain.includes('%'); time += 1) plain = decodeURIComponent(plain);
  } catch {
    return null;
  }
  return plain.includes('%') ? null : plain;
}

// in small letters, with only letters, digits and `/`, so that `check-out`, `check_out` and `checkOut`
// are one; the compatibility form also takes wide letters and accents apart
const stripped = (path: string): string => path.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}/]+/gu, '')
  .split('/').filter((segment) => segment !== '').map((segment) => `/${segment}`).join('');

/** A path as `refusalOf` compares it, '' for the root, or null when it cannot be decoded. */
export function plainPath(path: string): string | null {
  const plain = decoded(path);
  return plain === null ? null : stripped(plain);
}

/** Why an address is never asked by a check of the payment rules, or null when it may be. */
export function refusalOf({ href, pathname }: URL): string | null {
  if (href.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  const path = decoded(pathname);
  if (path === null) return 'its address cannot be decoded';
  if (/[?#]/.test(href) || /[?#]/.test(path)) return 'its address holds a query or a fragment';
  const plain = stripped(path);
  const word = ANY_WORD.exec(plain)?.[0] ?? WHOLE.exec(plain)?.[1];
  return word === undefined ? null : `its address holds "${word}", and asking it could change something`;
}
