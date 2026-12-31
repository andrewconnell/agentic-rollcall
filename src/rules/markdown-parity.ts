// Whether the markdown version of a page holds the text of the page. Both are
// cut into words, and a word of the page counts as there when it stands in the
// markdown with its neighbours, wherever that is. This is a guess, so it takes
// two signs to fail: most words missing, and a markdown version less than half
// as long as the page's content.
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
const FAILS = 50;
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

const isAround = (element: HTMLElement): boolean => isUnshown(element) || AROUND.has(tagOf(element))
  || AROUND_ROLES.has(roleOf(element)) || element.hasAttribute('data-markdown-ignore')
  || AROUND_CLASS.test(element.getAttribute('class') ?? '') || UNSELECTABLE.test(element.getAttribute('style') ?? '')
  || (!CONTENT.test(tagOf(element)) && AROUND_CLASS.test(element.getAttribute('id') ?? ''))
  || wordsOf(element, 'class').some((word) => AROUND_WORDS.has(word.toLowerCase()));

/** The page's main content: its only <main>, or else its only <article>, or else its body. */
function contentOf(root: HTMLElement): HTMLElement {
  const shown = elements(root, isUnshown);
  const only = (matches: (element: HTMLElement) => boolean): HTMLElement | undefined => {
    const found = shown.filter(matches);
    return found.length === 1 ? found[0] : undefined;
  };
  return only((element) => tagOf(element) === 'main' || roleOf(element) === 'main')
    ?? only((element) => tagOf(element) === 'article')
    ?? shown.find((element) => tagOf(element) === 'body') ?? root;
}

// The text of the content, read as written, and with each element set apart: elements with no white space between
// them glue their words, and highlighted code splits one word over several.
function readingsOf(content: HTMLElement): string[] {
  const skips = (element: HTMLElement): boolean => element !== content && isAround(element);
  return [false, true].map((apart) => visibleText(content, { skips, apart }));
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

function wordsIn(source: string): Words {
  const text = source.normalize('NFKC').replace(UNSEEN_MARKS, '');
  const words: string[] = [];
  const spans: Words['spans'] = [];
  for (const match of text.matchAll(WORD)) {
    words.push(match[0].toLowerCase());
    spans.push([match.index, match.index + match[0].length]);
  }
  return { text, words, spans };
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
    const { words } = wordsIn(part);
    for (let start = 0; start + RUN <= words.length; start += 1) runs.add(runAt(words, start));
  }
  return runs;
}

interface Compared { content: Words; missing: boolean[]; share: number }   // `share` of the words, in percent

// which words of the page are in no run that the markdown has too
function compare(text: string, runs: Set<string>): Compared {
  const content = wordsIn(text);
  const missing = content.words.map(() => true);
  for (let start = 0; start + RUN <= content.words.length; start += 1) {
    if (runs.has(runAt(content.words, start))) missing.fill(false, start, start + RUN);
  }
  return { content, missing, share: (missing.filter(Boolean).length / missing.length) * 100 };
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
    const [written, apart] = readingsOf(contentOf(pageHtml(page))) as [string, string];
    const all = wordsIn(written).words.length;
    if (all < LEAST) {
      return { status: 'skip', message: `${finalUrl} has fewer than ${LEAST} words of content in its HTML: ${all}` };
    }
    const plain = plainText(copy.markdown).replace(REFERENCE, ' ');
    const runs = runsOf(saidBy(copy.markdown, plain));
    const one = compare(written, runs);
    const other = compare(apart, runs);
    const { content, missing, share } = other.share < one.share ? other : one;
    const message = `${copy.url} lacks ${Math.ceil(share)}% of the ${content.words.length} words of the page's content`;
    if (share <= PASSES) return { status: 'pass', message };
    const found = `${message}${quoteOf(content, missing)}`;
    if (share <= FAILS || lengthOf(plain) * 2 >= lengthOf(written)) return { status: 'warn', message: found };
    // the rest may be in the next part
    return nextPart(copy, finalUrl) === null
      ? { status: 'fail', message: found }
      : { status: 'warn', message: `${found}; it links a next part` };
  },
};
