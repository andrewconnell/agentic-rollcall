// Whether the markdown version of a page holds the text of the page. Both are
// cut into words, and a word of the page counts as there when it stands in the
// markdown with its neighbours, wherever that is. This is a guess, as what is
// content and what stands around it cannot be told for sure, so only a stub
// fails: next to no words of the page, and a small part of its length.
import type { HTMLElement } from 'node-html-parser';
import {
  cut, elements, isUnshown, lengthOf, oneLine, pageHtml, roleOf, tagOf, visibleText, wordsOf, type Check,
} from '../own/check.ts';
import { plainText, type MarkdownText } from '../own/markdown.ts';
import { markdownCopy } from '../own/markdown-copy.ts';
import { nextPart } from './markdown-complete.ts';

const RUN = 4;                 // words in a row that are looked for
const LEAST = 100;             // words of content that a page is judged with
const PASSES = 10;             // percent that may be missing
const STUB = 90;               // the markdown is a stub when more is missing,
const SHORTER = 10;            // and its text is this many times shorter than the page's
const STRETCH = 8;             // missing words in a row that are quoted

// elements that are around the content, or work it
const AROUND = new Set(['nav', 'header', 'footer', 'aside', 'form', 'button', 'select', 'svg']);
// the same by role, with the row of labels of a set of tabs
const AROUND_ROLES = new Set(['navigation', 'banner', 'contentinfo', 'complementary', 'button', 'tablist']);
// words that a class holds: lists of the page's sections, menus, notices and labels that markdown has no use for
const AROUND_CLASS = /breadcrumb|pagination|table-of-contents|tableofcontents|theme-doc-toc|feedback|sr-only|cookie-?(?:banner|consent|notice)/i;
// classes that are exactly these: lists of sections, line numbers of code and rows of tab labels
const AROUND_WORDS = new Set([
  'toc', 'gutter', 'linenos', 'linenodiv', 'lineno', 'ln', 'lnt', 'line-numbers-wrapper', 'tabbed-labels', 'sd-tab-label',
]);
// what cannot be selected is left out of a copy, as line numbers are
const UNSELECTABLE = /user-select\s*:\s*none/i;
// an id of one of these names a part of the content, such as a section about pagination
const CONTENT = /^(?:section|article|main|h[1-6])$/;

// Parts of a class or an id that name what stands beside the content, as in `related-posts` or `docSidebar`. A class
// such as `has-sidebar` is of what holds the content, and one with a colon is a style and no name.
const BESIDE = /(?:^|[^a-z0-9])(?:sidebar|book-summary|toc|comments|related|share|newsletter)(?![a-z0-9])/;
const HOLDER = /^(?:has|with|no|without)-|:/;

function namesBeside(word: string): boolean {
  const name = word.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  return BESIDE.test(name) && !HOLDER.test(name);
}

const isMain = (element: HTMLElement): boolean => tagOf(element) === 'main' || roleOf(element) === 'main';

/** Tells which elements of a page are around its content. */
function aroundIn(root: HTMLElement): (element: HTMLElement) => boolean {
  // what holds the page's title or its <main> is not beside the content, whatever its class says
  const holders = new Set<HTMLElement | null>();
  for (const element of elements(root)) {
    if (tagOf(element) !== 'h1' && !isMain(element)) continue;
    for (let each: HTMLElement | null = element; each !== null && !holders.has(each); each = each.parentNode) holders.add(each);
  }
  return (element) => {
    if (isUnshown(element) || AROUND.has(tagOf(element)) || AROUND_ROLES.has(roleOf(element))
      || element.hasAttribute('data-markdown-ignore') || UNSELECTABLE.test(element.getAttribute('style') ?? '')
      || AROUND_CLASS.test(element.getAttribute('class') ?? '')) return true;
    const classes = wordsOf(element, 'class');
    if (classes.some((word) => AROUND_WORDS.has(word.toLowerCase()))) return true;
    const isHolder = holders.has(element);
    if (!isHolder && classes.some(namesBeside)) return true;
    if (CONTENT.test(tagOf(element))) return false;
    const id = element.getAttribute('id') ?? '';
    // Sphinx names the id of a section after its title
    return AROUND_CLASS.test(id) || (!isHolder && !classes.includes('section') && namesBeside(id));
  };
}

/** The page's main content: the only <article> in its only <main>, or else that <main>, the only <article>, or the body. */
function contentOf(root: HTMLElement, isAround: (element: HTMLElement) => boolean): HTMLElement {
  const shown = elements(root, isUnshown);
  const only = (found: HTMLElement[]): HTMLElement | undefined => (found.length === 1 ? found[0] : undefined);
  const main = only(shown.filter(isMain));
  // a comment or a teaser beside the content is often an article too
  return only(elements(main ?? root, isAround).filter((element) => tagOf(element) === 'article'))
    ?? main ?? shown.find((element) => tagOf(element) === 'body') ?? root;
}

// Characters that are never text, around the text of a link.
const OPEN = '\uFDD0';
const CLOSE = '\uFDD1';
const markLink = (element: HTMLElement): [string, string] | undefined =>
  (tagOf(element) === 'a' && element.hasAttribute('href') ? [OPEN, CLOSE] : undefined);

// The text of the content, read as written, and with each element set apart: elements with no white space between
// them glue their words, and highlighted code splits one word over several.
function readingsOf(content: HTMLElement, isAround: (element: HTMLElement) => boolean): string[] {
  const skips = (element: HTMLElement): boolean => element !== content && isAround(element);
  return [false, true].map((apart) => visibleText(content, { skips, apart, around: markLink }));
}

// scripts that are written without spaces, so each character of theirs is a word
const SPACELESS = ['Han', 'Hiragana', 'Katakana', 'Thai', 'Lao', 'Khmer', 'Myanmar']
  .map((name) => `\\p{Script_Extensions=${name}}`).join('');
const WORD = new RegExp(
  `(?=[\\p{L}\\p{M}\\p{N}])[${SPACELESS}]|(?:(?![${SPACELESS}])[\\p{L}\\p{M}\\p{N}])+`, 'gu',
);
// marks that a reader does not see, such as soft hyphens, which part no word
const UNSEEN_MARKS = /\p{Cf}/gu;

interface Words { text: string; words: string[]; spans: Array<[from: number, to: number]> }

const normal = (text: string): string => text.normalize('NFKC').replace(UNSEEN_MARKS, '');

function wordsIn(text: string): Words {
  const words: string[] = [];
  const spans: Words['spans'] = [];
  for (const match of text.matchAll(WORD)) {
    words.push(match[0].toLowerCase());
    spans.push([match.index, match.index + match[0].length]);
  }
  return { text, words, spans };
}

interface Content extends Words {
  linked: boolean[];       // for each word, whether it is in a link: menus and lists of posts are links
  counted: number;         // the words that are not
  length: number;          // characters of the text that is not
}

// the words of a text with marks around its links
function contentIn(marked: string): Content {
  let text = '';
  let outside = '';
  let depth = 0;           // a link left open holds the next
  const links: Array<[from: number, to: number]> = [];
  for (const part of marked.split(/([\uFDD0\uFDD1])/)) {
    if (part === OPEN) depth += 1;
    else if (part === CLOSE) depth -= 1;
    else {
      const own = normal(part);
      if (depth > 0) links.push([text.length, text.length + own.length]);
      else outside += own;
      text += own;
    }
  }
  const found = wordsIn(text);
  let at = 0;
  const linked = found.spans.map(([from, to]) => {
    while (at < links.length && links[at]![1] <= from) at += 1;
    return at < links.length && links[at]![0] < to;
  });
  return { ...found, linked, counted: linked.filter((each) => !each).length, length: lengthOf(outside) };
}

const runAt = (words: string[], start: number): string => words.slice(start, start + RUN).join(' ');

// the name of a reference after its text, as in `[text][name]`
const REFERENCE = /\]\[[^[\]\n]*\]/g;

// the marks of quotes, lists and tasks at the start of a line, which the HTML has as no text
const MARKS = /^\s*(?:>\s*)*(?:(?:[-*+]|\d{1,9}[.)])\s+)*(?:\[[ xX]\]\s+)?/;

// What the markdown says: its text, the same without the marks of its lists, and the title that only its front
// matter may give.
function saidBy(markdown: MarkdownText, plain: string): string[] {
  const unmarked = plain.split('\n')
    .map((line, index) => (markdown.lines[index]?.kind === 'code' ? line : line.replace(MARKS, '')));
  const front = markdown.lines.filter((line) => line.kind === 'front').map((line) => line.text);
  return [plain, unmarked.join('\n'), ...front];
}

// every run of words in a row that the markdown has
function runsOf(parts: string[]): Set<string> {
  const runs = new Set<string>();
  for (const part of parts) {
    const { words } = wordsIn(normal(part));
    for (let start = 0; start + RUN <= words.length; start += 1) runs.add(runAt(words, start));
  }
  return runs;
}

interface Compared { missing: boolean[]; share: number }   // `share` of the words outside links, in percent

// which words of the page, outside its links, are in no run that the markdown has too
function compare({ words, linked, counted }: Content, runs: Set<string>): Compared {
  const missing = linked.map((each) => !each);
  for (let start = 0; start + RUN <= words.length; start += 1) {
    if (runs.has(runAt(words, start))) missing.fill(false, start, start + RUN);
  }
  return { missing, share: (missing.filter(Boolean).length / counted) * 100 };
}

// the page's text where the first long stretch of missing words starts
function quoteOf({ text, spans }: Words, missing: boolean[]): string {
  let length = 0;
  for (const [index, gone] of missing.entries()) {
    length = gone ? length + 1 : 0;
    if (length === STRETCH) return `, such as "${cut(oneLine(text.slice(spans[index - STRETCH + 1]![0], spans[index]![1])))}"`;
  }
  return '';
}

export const markdownParity: Check = {
  rule: 'markdown-parity',
  judges: 'page',
  async run(page, ctx) {
    const { finalUrl } = page.response;
    const copy = await markdownCopy(page, ctx);
    if (copy === null) return { status: 'skip', message: `${finalUrl} has no markdown version` };
    const root = pageHtml(page);
    const isAround = aroundIn(root);
    const readings = readingsOf(contentOf(root, isAround), isAround).map(contentIn);
    const all = readings[0]!.counted;
    if (all < LEAST) {
      return { status: 'skip', message: `${finalUrl} has fewer than ${LEAST} words of content outside links in its HTML: ${all}` };
    }
    const plain = plainText(copy.markdown).replace(REFERENCE, ' ');
    const runs = runsOf(saidBy(copy.markdown, plain));
    const { content, missing, share } = readings.map((each) => ({ content: each, ...compare(each, runs) }))
      .reduce((one, other) => (other.share < one.share ? other : one));
    const message = `${copy.url} lacks ${Math.ceil(share)}% of the ${content.counted} words of the page's content`;
    if (share <= PASSES) return { status: 'pass', message };
    const found = `${message}${quoteOf(content, missing)}`;
    if (share <= STUB || lengthOf(plain) * SHORTER >= content.length) return { status: 'warn', message: found };
    // the rest may be in the next part
    return nextPart(copy, finalUrl) === null
      ? { status: 'fail', message: found }
      : { status: 'warn', message: `${found}; it links a next part` };
  },
};
