// Which addresses and operations that a site's files name are not asked, by their words. The
// first line of defense is with the callers, `charges.ts` and `api-calls.ts`: a GET without a
// payment, a body or credentials, only for an operation that the site's own document describes,
// on its origin, following no redirect. This is a second one, for a GET that changes something
// all the same. A list of words is never complete, so it is a precaution and no guarantee. A
// word too many only leaves an operation unjudged.

const MOST_LENGTH = 2_000;     // characters of an address or a name
const MOST_DECODED = 3;        // times that an address can be encoded

// Part of a word is enough, as in `createorder`. These also cover longer
// words: `pay` covers `payment`, `order` covers `reorder`, `abonn` `abonnement`.
const STEMS = [
  // a cart and a checkout
  'cart', 'basket', 'trolley', 'shoppingbag', 'warenkorb', 'panier', 'carrito', 'carro', 'cesta', 'carrello', 'winkelwagen', 'winkelmand',
  'carrinho', 'sacola', 'koszyk', 'varukorg', 'kundvagn', 'kurv', 'sepet', 'checkout', 'kasse', 'caisse', 'cassa', 'caixa',
  'kassa', 'kosik', 'ostoskor',
  // an order, a purchase, a payment and a subscription
  'order', 'bestel', 'commande', 'pedido', 'ordine', 'encomend', 'buy', 'kauf', 'achat', 'achet', 'compra', 'acquist',
  'kopen', 'koop', 'purchase', 'acquire', 'pay', 'zahl', 'betal', 'paiement', 'pago', 'paga', 'afreken', 'regler', 'zamow', 'tramitar',
  'finalizar', 'abschliess', 'charge',
  'subscri', 'suscri', 'iscri', 'inscri', 'assin', 'abonn', 'donat', 'spend', 'book', 'buch', 'prenot', 'reserv', 'hire',
  'refund', 'transfer', 'topup', 'withdraw', 'deposit', 'redeem', 'claim', 'fund', 'debit', 'wire', 'remit', 'settle',
  'capture', 'void', 'mint', 'swap', 'stake', 'invoice', 'billing', 'renew', 'upgrade', 'downgrade', 'trial',
  // another change
  'cancel', 'delete', 'remove', 'destroy', 'purge', 'clear', 'empty', 'terminate', 'revoke', 'supprim', 'elimin',
  'loesch', 'losch', 'kuendig', 'kundig', 'create', 'update', 'modify', 'change', 'reset', 'save', 'add', 'toevoeg',
  'ajout', 'aggiung', 'adicion', 'anadir', 'hinzufueg', 'hinzufug', 'submit', 'send', 'publish', 'confirm', 'approve', 'activat', 'enable',
  'disable', 'execute', 'trigger', 'vote', 'start', 'stop', 'verify', 'callback', 'sync', 'export', 'download', 'flush', 'erase',
  'shutdown', 'install', 'borrar', 'apagar', 'excluir', 'verwijder', 'entfern', 'rimuov',
  'reboot', 'rollback', 'reindex', 'toggle',
  // an account
  'register', 'signup', 'signin', 'signon', 'signout', 'login', 'logout', 'logoff', 'auth', 'join', 'enroll', 'anmeld', 'connexion',
];
const ANY_STEM = new RegExp(STEMS.join('|'));
// short ones that other words end in or hold, as `current`, `dataset` and `credits`: only at the start of a word,
// and never `settings`
const STARTS = /(?<!\p{L})(?:rent|set(?!tings?(?!\p{L}))|tip|bid|edit)/u;
// a word that a sentence can write as two, and a `/` can part
const SPLIT = /(?<!\p{L})(?:check|sign|log|top)\P{L}+(?:out|up|in)(?!\p{L})/u;
// words that are common within others, such as `new` in `news` and `end` in `trend`: only on their own
const THINGS = [
  'bag', 'new', 'gift', 'sale', 'ship', 'credit', 'ticket', 'issue', 'plan', 'now', 'membership', 'wishlist', 'newsletter',
  'off', 'opt', 'optin', 'optout', 'password',
];
const ACTS = [
  'accept', 'apply', 'archive', 'close', 'deploy', 'drop', 'end', 'follow', 'generate', 'import', 'increment', 'insert',
  'invite', 'kill', 'leave', 'like', 'lock', 'message', 'notify', 'pause', 'process', 'refresh', 'reject', 'replace',
  'restore', 'rotate', 'run', 'suspend', 'unlock', 'upload', 'wipe', 'write',
];
const WHOLE = new RegExp(`(?<!\\p{L})(?:${[...THINGS, ...ACTS].join('|')})(?!\\p{L})`, 'u');
// `Rejects an item`: what an operation does, in its summary's first word
const THIRD_PERSON = new RegExp(`^\\P{L}*(${ACTS.join('|')})e?s(?!\\p{L})`, 'u');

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

const held = (what: string, word: string): string => `${what} holds "${word}", and asking it could change something`;

/** The first word of a change that a name or a sentence holds, or null. It is read word by word. */
export function wordOfChange(text: string): string | null {
  const words = apart(text);
  return (ANY_STEM.exec(words) ?? STARTS.exec(words) ?? SPLIT.exec(words) ?? WHOLE.exec(words))?.[0] ?? null;
}

// as `wordOfChange`, but also as if no punctuation parted the words of an address
function wordInPath(path: string): string | null {
  return ANY_STEM.exec(stripped(path))?.[0] ?? wordOfChange(path)?.replace(/\P{L}/gu, '') ?? null;
}

/** A path as API addresses are compared, '' for the root, or null when it cannot be decoded. */
export function plainPath(path: string): string | null {
  const plain = decoded(path);
  return plain === null ? null : stripped(plain);
}

/** Why an address that a file of the site names is not asked, or null when it may be. The host is not judged. */
export function refusalOf({ href, pathname }: URL): string | null {
  if (href.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  const path = decoded(pathname);
  if (path === null) return 'its address cannot be decoded';
  if (/[?#]/.test(href) || /[?#]/.test(path)) return 'its address holds a query or a fragment';
  if (/[{}<>[\]]|\/:/.test(path)) return 'its address holds a path template';
  // the words are those of a few languages, so another script cannot be read
  if (/[^\x00-\x7f]/.test(path)) return 'its address holds a character outside ASCII';
  const word = wordInPath(path);
  return word === null ? null : held('its address', word);
}

/**
 * Why the address of a file to read, such as a description of the API, is not asked, or null. It may
 * have a query, whose words are read like those of the path. A file whose name is one of those that
 * `isKnown` takes is safe to read wherever it is, so only its query is judged.
 */
export function refusalOfFile({ origin, pathname, search }: URL, isKnown?: (name: string) => boolean): string | null {
  if (pathname.length + search.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  const query = decoded(search);
  if (query === null) return 'its query cannot be decoded';
  const word = wordInPath(query.replace(/[?&=+]/g, '/'));
  if (word !== null) return held('its query', word);
  const name = pathname.slice(pathname.lastIndexOf('/') + 1);
  // an encoded slash can hide another name in this one
  return isKnown?.(name) === true && !name.includes('%') ? null : refusalOf(new URL(origin + pathname));
}

// what a link of a page does and not only shows, as the whole of a segment or of a part of the query
const DEEDS = new Set([
  'add', 'addtobag', 'addtobasket', 'addtocart', 'authorise', 'authorize', 'basket', 'buy', 'buynow', 'cancel', 'cart', 'checkout',
  'confirm', 'create', 'delete', 'destroy', 'disable', 'donate', 'erase', 'execute', 'logoff', 'logout', 'optout', 'order', 'pay',
  'purchase', 'purge', 'redeem', 'refund', 'remove', 'reset', 'revoke', 'shutdown', 'signoff', 'signout', 'submit', 'subscribe',
  'terminate', 'transfer', 'trigger', 'unsubscribe', 'update', 'vote', 'withdraw',
]);

/**
 * Why a web page that a link or a redirect leads to is not asked, or null. The words of `refusalOf` are those of
 * many pages that only tell of a thing, such as `/docs/getting-started`, so here a word counts only on its own.
 */
export function refusalOfPage({ pathname, search }: URL): string | null {
  if (pathname.length + search.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  const [path, query] = [decoded(pathname), decoded(search)];
  if (path === null || query === null) return 'its address cannot be decoded';
  const parts = [...path.replace(/\.[a-z]{2,5}(?=\/|$)/gi, '').split('/'), ...query.split(/[?&=+/]/)];
  const word = parts.map((part) => stripped(part).slice(1)).find((part) => DEEDS.has(part));
  return word === undefined ? null : held('its address', word);
}

// letters that no word of the list has, once accents are off
const FOREIGN = /[^\P{L}a-zA-Z]/u;

// the act that the first word of a sentence names, as in `Rejects an item` and `Applies a filter`
const doneBy = (text: string): string | null =>
  THIRD_PERSON.exec(apart(text).replace(/^(\P{L}*\p{L}+)ies(?!\p{L})/u, '$1ys'))?.[1] ?? null;

/** Why the `operationId` or the `summary` of an operation keeps it from being asked, or null. */
export function refusalByName(operation: Record<string, unknown>): string | null {
  for (const key of ['operationId', 'summary']) {
    const text = operation[key];
    if (typeof text !== 'string') continue;
    if (text.length > MOST_LENGTH) return `its ${key} is longer than ${MOST_LENGTH} characters`;
    // a summary is a sentence in the site's language; an id in another script is unusual
    if (key === 'operationId' && FOREIGN.test(apart(text))) return `its ${key} holds letters that are not Latin`;
    const word = wordOfChange(text) ?? (key === 'summary' ? doneBy(text) : null);
    if (word !== null) return held(`its ${key}`, word);
  }
  return null;
}
