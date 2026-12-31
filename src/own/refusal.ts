// Which operations the payment checks do not ask, by their words. The first line of
// defense is in `charges.ts`: a GET without a payment, a body or credentials, only for
// an operation that the site's own document describes, on its origin, following no
// redirect. This is a second one, for a GET that changes something all the same. A
// list of words is never complete, so it is a precaution and no guarantee. A word too
// many only leaves an operation unjudged.

const MOST_LENGTH = 2_000;     // characters of an address
const MOST_DECODED = 3;        // times that an address can be encoded

// Part of a word is enough, as in `createorder`. These also cover longer
// words: `pay` covers `payment`, `order` covers `reorder`, `abonn` `abonnement`.
const STEMS = [
  // a cart and a checkout
  'cart', 'basket', 'trolley', 'shoppingbag', 'warenkorb', 'panier', 'carrito', 'carro', 'cesta', 'carrello', 'winkelwagen',
  'carrinho', 'sacola', 'koszyk', 'varukorg', 'kundvagn', 'kurv', 'sepet', 'checkout', 'kasse', 'caisse', 'cassa', 'caixa',
  'kassa', 'kosik', 'ostoskor',
  // an order, a purchase, a payment and a subscription
  'order', 'bestel', 'commande', 'pedido', 'ordine', 'encomend', 'buy', 'kauf', 'achat', 'achet', 'compra', 'acquist',
  'kopen', 'koop', 'purchase', 'acquire', 'pay', 'zahl', 'betal', 'paiement', 'pago', 'paga', 'afreken', 'regler', 'zamow', 'tramitar',
  'finalizar', 'abschliess', 'charge',
  'subscri', 'suscri', 'iscriv', 'inscri', 'assin', 'abonn', 'donat', 'spend', 'book', 'buch', 'prenot', 'reserv', 'hire',
  'refund', 'transfer', 'topup', 'withdraw', 'deposit', 'redeem', 'claim', 'fund', 'debit', 'wire', 'remit', 'settle',
  'capture', 'void', 'mint', 'swap', 'stake', 'invoice', 'billing', 'renew', 'upgrade', 'downgrade', 'trial',
  // another change
  'cancel', 'delete', 'remove', 'destroy', 'purge', 'clear', 'empty', 'terminate', 'revoke', 'supprim', 'elimin',
  'loesch', 'losch', 'kuendig', 'kundig', 'create', 'update', 'modify', 'change', 'reset', 'save', 'add', 'toevoeg',
  'ajout', 'aggiung', 'adicion', 'anadir', 'hinzufueg', 'hinzufug', 'submit', 'send', 'publish', 'confirm', 'approve', 'activat', 'enable',
  'disable', 'execute', 'trigger', 'vote',
  // an account
  'register', 'signup', 'signin', 'signout', 'login', 'logout', 'auth', 'join', 'enroll', 'anmeld',
];
const ANY_STEM = new RegExp(STEMS.join('|'));
// short ones that other words end in or hold, as `current`, `dataset` and `credits`: only at the start of a word
const STARTS = /(?<!\p{L})(?:rent|set|tip|bid|edit)/u;
// a word that a sentence can write as two
const SPLIT = /(?<!\p{L})(?:check|sign|log|top)\P{L}+(?:out|up|in)(?!\p{L})/u;
// a word that a `/` can part, as in `/check/out`
const PARTED = /checkout|signup|signin|signout|login|logout|topup/;
// words that are common within others, such as `new` in `news` and `end` in `trend`: only on their own
const WHOLE = new RegExp(`(?<!\\p{L})(?:${[
  'bag', 'new', 'gift', 'sale', 'ship', 'credit', 'ticket', 'issue', 'plan', 'now', 'membership', 'wishlist', 'newsletter',
  'accept', 'apply', 'close', 'deploy', 'drop', 'end', 'erase', 'follow', 'generate', 'import', 'increment', 'insert', 'like',
  'message', 'notify', 'off', 'opt', 'optin', 'optout', 'password', 'pause', 'reject', 'replace', 'restart', 'run', 'start',
  'stop', 'suspend', 'unlock', 'upload', 'verify', 'wipe', 'write',
].join('|')})(?!\\p{L})`, 'u');

// without its percent-encoding, however often it was applied, or null; `;` and `\` part segments as `/` does
function decoded(path: string): string | null {
  let plain = path;
  try {
    for (let time = 0; time < MOST_DECODED && plain.includes('%'); time += 1) plain = decodeURIComponent(plain);
  } catch {
    return null;
  }
  return plain.includes('%') ? null : plain.replace(/[;\\]/g, '/');
}

// in small letters, with only letters, digits and `/`, so that `check-out`, `check_out` and `checkOut`
// are one; the compatibility form also takes accents off
const stripped = (text: string): string => text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}/]+/gu, '')
  .split('/').filter((segment) => segment !== '').map((segment) => `/${segment}`).join('');

// in small letters, its words still parted by punctuation and, for `myBag` and `APIKey`, by a space
const apart = (text: string): string => text.normalize('NFKD').replace(/\p{M}+/gu, '')
  .replace(/(\p{Ll})(?=\p{Lu})|(\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$& ').toLowerCase();

/** The first word of a change that a name or a sentence holds, or null. It is read word by word. */
export function wordOfChange(text: string): string | null {
  const words = apart(text);
  return (ANY_STEM.exec(words) ?? STARTS.exec(words) ?? SPLIT.exec(words) ?? WHOLE.exec(words))?.[0] ?? null;
}

// as `wordOfChange`, but also as if no punctuation parted the words of an address
function wordInPath(path: string): string | null {
  const plain = stripped(path);
  return (ANY_STEM.exec(plain) ?? PARTED.exec(plain.replaceAll('/', '')))?.[0] ?? wordOfChange(path);
}

/** A path as API addresses are compared, '' for the root, or null when it cannot be decoded. */
export function plainPath(path: string): string | null {
  const plain = decoded(path);
  return plain === null ? null : stripped(plain);
}

/** Why the address of an operation is not asked by a check of the payment rules, or null when it may be. */
export function refusalOf({ href, pathname }: URL): string | null {
  if (href.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  const path = decoded(pathname);
  if (path === null) return 'its address cannot be decoded';
  if (/[?#]/.test(href) || /[?#]/.test(path)) return 'its address holds a query or a fragment';
  // the words are those of a few languages, so another script cannot be read
  if (/[^\x00-\x7f]/.test(path)) return 'its address holds a character outside ASCII';
  const word = wordInPath(path);
  return word === null ? null : `its address holds "${word}", and asking it could change something`;
}
