// Writing text that came from a scanner into markdown. None of it is
// trusted: it must not open an HTML tag, leave its table cell or make a
// link to anything but a web address.

import { neutralise } from '../neutralise.ts';

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

// keeps one long message from filling a page; longer than any that the
// recorded scans hold
export const MESSAGE_CAP = 1000;

// A scanner's message at a length a person reads. Cut it before it is
// escaped, so that no escape is cut in two.
export function shorten(text: string, cap = MESSAGE_CAP): string {
  if (text.length <= cap) return text;
  // nor a character that takes two code units
  return `${text.slice(0, cap).replace(/[\uD800-\uDBFF]$/, '')}…`;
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

// what stands for an empty text
const NONE = '(none)';

// white space, and characters that nobody sees: controls, marks that turn the direction of a
// text or have no width, and halves of a character
const UNSEEN = /[\s\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]+/gu;

/** The text of an add-on on one line, at a length a person reads, or '(none)'. Not escaped. */
export function plain(text: string): string {
  return shorten(text).replace(UNSEEN, (run) => (/[\s\p{Cc}]/u.test(run) ? ' ' : '')).trim() || NONE;
}

/**
 * The text of an add-on in markdown, outside a table. In a code span GitHub makes no link, mention,
 * reference, image or emoji, and only a backtick could end it. An escape would show as typed, so a
 * runner's `##[` is broken as everywhere else that no bracket is escaped.
 */
export function codeSpan(text: string): string {
  const line = plain(text);
  return line === NONE ? line : `\`${neutralise(line.replaceAll('`', 'ʼ'))}\``;
}

/** The same in a table cell, where a pipe ends the cell also inside a code span. */
export function codeCell(text: string): string {
  // a backslash before the escape could take it for its own, so a space parts them
  return codeSpan(text).replace(/(?<=\\)\|/g, ' |').replaceAll('|', '\\|');
}
