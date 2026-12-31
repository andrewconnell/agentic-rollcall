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
 * have a query, whose words are read like those of the path. The words of a name that `isKnown` takes
 * are not read, only those of the folders before it.
 */
export function refusalOfFile({ origin, pathname, search }: URL, isKnown?: (name: string) => boolean): string | null {
  if (pathname.length + search.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  const query = decoded(search);
  if (query === null) return 'its query cannot be decoded';
  const word = wordInPath(query.replace(/[?&=+]/g, '/'));
  if (word !== null) return held('its query', word);
  const name = pathname.slice(pathname.lastIndexOf('/') + 1);
  // an encoded slash can hide another name in this one
  const waived = isKnown?.(name) === true && !name.includes('%');
  return refusalOf(new URL(origin + (waived ? pathname.slice(0, -name.length) : pathname)));
}

// what a link of a page does and not only shows, as the whole of a segment or of a part of the query
const DEEDS = new Set([
  'add', 'addtobag', 'addtobasket', 'addtocart', 'authorise', 'authorize', 'basket', 'buy', 'buynow', 'cancel', 'cart', 'checkout',
  'confirm', 'create', 'delete', 'destroy', 'disable', 'donate', 'erase', 'execute', 'logoff', 'logout', 'optout', 'order', 'pay',
  'purchase', 'purge', 'redeem', 'refund', 'remove', 'reset', 'revoke', 'shutdown', 'signoff', 'signout', 'submit', 'subscribe',
  'terminate', 'transfer', 'trigger', 'unsubscribe', 'update', 'vote', 'withdraw',
]);

/**
 * As `refusalOfHop`, by the acts that are refused as the whole of a segment or of a part of the query. The words of `refusalOf` are those of
 * many pages that only tell of a thing, such as `/docs/getting-started`, so here a word counts only on its own.
 */
function refusalOfPage({ pathname, search }: URL): string | null {
  if (pathname.length + search.length > MOST_LENGTH) return `its address is longer than ${MOST_LENGTH} characters`;
  const [path, query] = [decoded(pathname), decoded(search)];
  if (path === null || query === null) return 'its address cannot be decoded';
  const parts = [...path.replace(/\.[a-z]{2,10}(?=\/|$)/gi, '').split('/'), ...query.split(/[?&=+/]/)];
  const word = parts.map((part) => stripped(part).slice(1)).find((part) => DEEDS.has(part));
  return word === undefined ? null : held('its address', word);
}

const SIGN_IN = new Set([
  'login', 'logon', 'signin', 'signup', 'sso', 'saml', 'oauth', 'oauth2', 'auth', 'authorize', 'authorise', 'authorization', 'openid',
]);
const HOP_DEEDS = new Set([
  ...DEEDS, 'activate', 'deactivate', 'verify', 'payment',
]);
// parameters that start a sign-in, and more that only carry it on
const STARTS_SIGN_IN = new Set(['client_id', 'redirect_uri', 'response_type', 'samlrequest']);
const SIGN_IN_PARAMETERS = new Set([...STARTS_SIGN_IN, 'code', 'token', 'state', 'id_token', 'access_token', 'nonce', 'scope']);

const hasParameter = ({ searchParams }: URL, names: ReadonlySet<string>): boolean =>
  [...searchParams.keys()].some((name) => names.has(name.toLowerCase()));

/** True for an address whose query is that of a request to sign in. */
export const startsSignIn = (url: URL): boolean => hasParameter(url, STARTS_SIGN_IN);

// the words of each segment, as it is written, as one word, and two at a time for `sign-in`
const wordsOfPath = (path: string): string[] => path.toLowerCase().split('/').flatMap((segment) => {
  const words = segment.split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '');
  return [words.join(''), ...words, ...words.slice(1).map((word, index) => words[index]! + word)];
});

/** True for an address that a site sends a visitor to who is not signed in, by its words. */
export function isSignIn(url: URL): boolean {
  const words = wordsOfPath(decoded(url.pathname) ?? '');
  return hasParameter(url, STARTS_SIGN_IN) || words.some((word) => SIGN_IN.has(word) || word === 'account' || word === 'accounts');
}

/** Why a redirect of a web page is not followed, and whether for a sign-in. Null when it may be. */
export interface Unfollowed { why: string; signIn: boolean }
export function refusalOfHop(url: URL): Unfollowed | null {
  const words = wordsOfPath(decoded(url.pathname) ?? '');
  if (words.some((word) => SIGN_IN.has(word)) || hasParameter(url, SIGN_IN_PARAMETERS)) return { why: 'it is a sign-in', signIn: true };
  const deed = words.find((word) => HOP_DEEDS.has(word));
  const why = deed === undefined ? refusalOfPage(url) : held('its address', deed);
  return why === null ? null : { why, signIn: false };
}

// what a page can do to the account of its visitor, alone or with the thing that it is done to
const ENDS = new Set(['logout', 'logoff', 'signout', 'signoff', 'delete', 'remove', 'unsubscribe', 'deactivate', 'activate', 'confirm', 'verify']);
const OF_ACCOUNT = new Set(['account', 'email', 'user', 'me', 'subscription']);
const ACCOUNT_ACTS = new Set([...ENDS].flatMap((act) => [act, ...[...OF_ACCOUNT].map((thing) => act + thing)]));

/**
 * Why a web page that a link leads to is not asked, or null. Milder than `refusalOfHop`, as many pages
 * only tell of an act, such as `/blog/how-to-verify-email`: only the last segment counts, from its start, unless the address has a query.
 */
export function refusalOfLink(url: URL): string | null {
  if (hasParameter(url, SIGN_IN_PARAMETERS)) return 'it is a sign-in';
  // with a query, an act anywhere in the address has what it takes to be done
  const done = url.search === '' ? null : refusalOfPage(url);
  if (done !== null) return done;
  const segments = url.pathname.split('/').filter((segment) => segment !== '');
  const last = segments.at(-1)?.replace(/(?:;|%3b).*$/i, '').replace(/\.[a-z]{2,10}$/i, '') ?? '';
  const words = (decoded(last) ?? last).toLowerCase().split(/[-_./ ]+/).filter((word) => word !== '');
  // the act as one word or as two, as in `log-out`, and what follows it
  const act = [1, 2].map((count) => ({ name: words.slice(0, count).join(''), next: words[count] }))
    .find(({ name, next }) => ACCOUNT_ACTS.has(name) && (next === undefined || OF_ACCOUNT.has(next) || !ENDS.has(name)));
  return act === undefined ? null : held('its address', act.name);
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
