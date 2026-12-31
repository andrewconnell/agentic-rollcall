// Whether the markdown version of a page holds the text of the page. Both are
// cut into words, and a word of the page counts as there when it stands in the
// markdown with its neighbours, wherever that is.
import type { HTMLElement } from 'node-html-parser';
import {
  cut, elements, isUnshown, oneLine, pageHtml, roleOf, tagOf, visibleText, wordsOf, type Check,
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
  'toc', 'gutter', 'linenos', 'linenodiv', 'lineno', 'line-numbers-wrapper', 'tabbed-labels', 'sd-tab-label',
]);

const isAround = (element: HTMLElement): boolean => isUnshown(element) || AROUND.has(tagOf(element))
  || AROUND_ROLES.has(roleOf(element)) || element.hasAttribute('data-markdown-ignore')
  || AROUND_CLASS.test(element.getAttribute('class') ?? '') || AROUND_CLASS.test(element.getAttribute('id') ?? '')
  || wordsOf(element, 'class').some((word) => AROUND_WORDS.has(word.toLowerCase()));

/** The text of the page's main content: its only <main>, or else its only <article>, or else its body. */
function contentOf(root: HTMLElement): string {
  const shown = elements(root, isUnshown);
  const only = (matches: (element: HTMLElement) => boolean): HTMLElement | undefined => {
    const found = shown.filter(matches);
    return found.length === 1 ? found[0] : undefined;
  };
  const content = only((element) => tagOf(element) === 'main' || roleOf(element) === 'main')
    ?? only((element) => tagOf(element) === 'article')
    ?? shown.find((element) => tagOf(element) === 'body') ?? root;
  return visibleText(content, { skips: (element) => element !== content && isAround(element) });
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

// What the markdown says, with the title that only its front matter may give.
const saidBy = (markdown: MarkdownText): string[] => [
  plainText(markdown).replace(REFERENCE, ' '),
  ...markdown.lines.filter((line) => line.kind === 'front').map((line) => line.text),
];

// which words of `page` are in no run of words that `markdown` has too
function missingFrom(page: string[], markdown: MarkdownText): boolean[] {
  const runs = new Set<string>();
  for (const part of saidBy(markdown)) {
    const { words } = wordsIn(part);
    for (let start = 0; start + RUN <= words.length; start += 1) runs.add(runAt(words, start));
  }
  const missing = page.map(() => true);
  for (let start = 0; start + RUN <= page.length; start += 1) {
    if (runs.has(runAt(page, start))) missing.fill(false, start, start + RUN);
  }
  return missing;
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
    const content = wordsIn(contentOf(pageHtml(page)));
    const all = content.words.length;
    if (all < LEAST) {
      return { status: 'skip', message: `${finalUrl} has fewer than ${LEAST} words of content in its HTML: ${all}` };
    }
    const missing = missingFrom(content.words, copy.markdown);
    const share = (missing.filter(Boolean).length / all) * 100;
    const message = `${copy.url} lacks ${Math.ceil(share)}% of the ${all} words of the page's content`;
    if (share <= PASSES) return { status: 'pass', message };
    const found = `${message}${quoteOf(content, missing)}`;
    if (share <= FAILS) return { status: 'warn', message: found };
    // the rest may be in the next part
    return nextPart(copy, finalUrl) === null
      ? { status: 'fail', message: found }
      : { status: 'warn', message: `${found}; it links a next part` };
  },
};
