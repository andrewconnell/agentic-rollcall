// Whether an address that a file of a site names may be asked. A site, or a
// mistake in its API document, must not make the scanner buy, sign in or
// change something. A refusal costs a verdict; the wrong request costs more.

const LONGEST = 2_000;
const DECODES = 3;

// Looked for anywhere in a segment, so `payload` and `address` are refused too.
const ACTS = [
  'cart', 'basket', 'checkout', 'order', 'buy', 'purchase', 'pay', 'charge', 'subscri', 'donat', 'book', 'reserv',
  'refund', 'transfer', 'topup', 'withdraw', 'invoice', 'billing', 'renew', 'cancel', 'delete', 'remove', 'create',
  'update', 'add', 'submit', 'send', 'register', 'signup', 'login', 'logout', 'auth',
  // other effects that a GET of an API can have
  'signin', 'signon', 'signout', 'logoff', 'reset', 'revoke', 'confirm', 'verify', 'callback', 'trigger', 'start',
  'stop', 'sync', 'export', 'download', 'purge', 'flush', 'destroy', 'erase', 'shutdown', 'execute', 'approve',
  'activate', 'install', 'publish',
  // the same in other languages, without accents
  'warenkorb', 'kaufen', 'kasse', 'bezahl', 'zahlung', 'buchung', 'anmeld', 'abmeld', 'losch', 'loesch',
  'panier', 'achat', 'achet', 'commande', 'paiement', 'abonn', 'connexion', 'supprim',
  'carrito', 'cesta', 'compra', 'pedido', 'pagar', 'pago', 'suscri', 'inscri', 'elimina', 'borrar',
  'carrello', 'acquist', 'ordine', 'pagament', 'iscri', 'carrinho', 'assina', 'excluir', 'apagar',
  'winkelwagen', 'winkelmand', 'bestel', 'betal', 'afreken', 'verwijder', 'varukorg', 'kassa', 'koszyk', 'zamow',
];
const WHOLE = new Set(['bag', 'new']);      // refused only as a whole segment: `news` is no act
const RUN = /(^|[^a-z])run([^a-z]|$)/i;     // only as a word: `truncated` holds it too

// full-width letters become plain ones, and accents are taken off
const folded = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '');
const otherScript = (text: string): boolean => /[^\P{L}a-z]/iu.test(text);

const segmentActs = (segment: string): boolean => {
  const plain = segment.toLowerCase().replace(/[^a-z0-9]/g, '');
  return WHOLE.has(plain) || ACTS.some((word) => plain.includes(word))
    || RUN.test(segment.replace(/([a-z])(?=[A-Z])/g, '$1 '));
};

/** True when a name, such as an operation's id, may stand for something that has an effect, or cannot be read. */
export function namesAct(name: string): boolean {
  if (name.length > LONGEST) return true;
  const text = folded(name);
  return otherScript(text) || segmentActs(text);
}

function decoded(path: string): string | null {
  let text = path;
  try {
    for (let time = 0; time < DECODES && text.includes('%'); time += 1) text = decodeURIComponent(text);
  } catch {
    return null;
  }
  return text.includes('%') ? null : text;
}

/** Why the absolute `address` must not be asked, or null when it may be. The host is not judged. */
export function refusalOf(address: string): string | null {
  if (address.length > LONGEST) return `is longer than ${LONGEST} characters`;
  const url = URL.parse(address);         // takes out `..`, tabs and backslashes, as a request does
  if (url === null) return 'is no absolute address';
  if (/[?#]/.test(address)) return 'holds a query or a fragment';
  const path = decoded(url.pathname);
  if (path === null) return 'cannot be decoded in full';
  if (/[?#]/.test(path)) return 'holds a query or a fragment';
  if (/[{}<>[\]]|\/:/.test(path)) return 'holds a path template';
  const text = folded(path);
  if (otherScript(text)) return 'holds letters of another script';
  return text.split(/[/\\]/).some(segmentActs) ? 'names an act, such as buying, signing in or changing something' : null;
}
