// Writing text that came from a scanner into markdown. None of it is
// trusted: it must not open an HTML tag, leave its table cell or make a
// link to anything but a web address.

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

// keeps one long message from filling a page; longer than any that the
// recorded scans hold
export const MESSAGE_CAP = 1000;

// A scanner's message at a length a person reads. Cut it before it is
// escaped, so that no escape is cut in two.
export function shorten(text: string): string {
  if (text.length <= MESSAGE_CAP) return text;
  // nor a character that takes two code units
  return `${text.slice(0, MESSAGE_CAP).replace(/[\uD800-\uDBFF]$/, '')}…`;
}

// One line of text outside a table. Brackets are escaped so the text
// cannot open a link or an image; backslashes first, so that one in the
// text cannot undo an escape.
export function inline(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/[\\[\]]/g, '\\$&')
    .replace(/[&<>]/g, (found) => ENTITIES[found]!);
}

// one line of text inside a table cell
export function cell(text: string): string {
  return inline(text).replaceAll('|', '\\|');
}

// The address as a link destination, or null when it is not a web address.
// A pipe would split a table cell and a parenthesis end the destination.
// A fragment may hold `##[`, which a workflow runner reads as a command;
// other brackets stay, because an IPv6 host needs its own.
export function webUrl(url: string): string | null {
  const parsed = URL.parse(url);
  if (parsed?.protocol !== 'https:' && parsed?.protocol !== 'http:') return null;
  return parsed.href
    .replaceAll('##[', '##%5B')
    .replace(/[|()]/g, (found) => `%${found.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function link(text: string, url: string): string {
  const href = webUrl(url);
  if (href === null) return inline(text);
  return `[${cell(text)}](${href})`;
}

// white space, and characters that nobody sees: controls, marks that turn the direction of a
// text or have no width, and halves of a character
const UNSEEN = /[\s\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]+/gu;

function seen(text: string): string {
  return text.replace(UNSEEN, (run) => (/\s/.test(run) ? ' ' : '')).trim();
}

/** The text of an add-on on one line, at a length a person reads. Not escaped. */
export function plain(text: string): string {
  return seen(shorten(text));
}

// A space without width. GitHub links a name, an address or a number in the
// text it has rendered, where an escape is gone, so only a character between
// its parts keeps it from doing so.
const APART = '\u200B';

/**
 * One line of an add-on's text, in a table cell or outside: it mentions
 * nobody, links nothing, opens no markup and is no command to a workflow
 * runner. Stricter than `inline` and `cell`, which leave all but brackets,
 * HTML and pipes. It cuts nothing: `plain` comes first.
 */
export function inert(text: string): string {
  return seen(text)
    .replace(/[@#]|:(?=[:/])|www(?=\.)|\bgh(?=-\d)/gi, `$&${APART}`)
    .replace(/[\\`*_[\]~|$]/g, '\\$&')
    .replace(/[&<>]/g, (found) => ENTITIES[found]!);
}
