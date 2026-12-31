// How much a reader takes in before the content, such as long menus.
import type { HTMLElement } from 'node-html-parser';
import { elements, lengthOf, pageHtml, pageText, roleOf, tagOf, visibleText, type Check } from '../own/check.ts';

const FEW = 2_000;             // characters of text before the content
const SMALL_SHARE = 0.1;       // of all text
const MANY = 10_000;
const MOST = 0.5;
const LATE = 100_000;          // characters into the HTML
const PARAGRAPH = 80;          // characters that make a <p> content
// East Asian wide characters, each of which says about as much as two others
const WIDE = /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/gu;
// a paragraph in one of these belongs to what is around the content
const AROUND = new Set(['nav', 'header', 'footer', 'aside']);

const isParagraph = (element: HTMLElement): boolean => {
  const text = visibleText(element);
  return lengthOf(text) + (text.match(WIDE)?.length ?? 0) >= PARAGRAPH;
};

// `guessed` says that a paragraph alone marks the start, which may be a note after the content
function startOf(root: HTMLElement): { start: HTMLElement; guessed: boolean } | undefined {
  // Elements under which no <p> is a start: those around the content, and
  // those in a paragraph already found short. A parent comes before its
  // children, so one mark on each child reaches all under it.
  const passed = new Set<HTMLElement>();
  for (const element of elements(root)) {
    const tag = tagOf(element);
    if (tag === 'main' || tag === 'article' || tag === 'h1' || roleOf(element) === 'main') {
      return { start: element, guessed: false };
    }
    const inside = passed.has(element);
    if (!inside && tag === 'p' && isParagraph(element)) return { start: element, guessed: true };
    if (inside || tag === 'p' || AROUND.has(tag)) {
      for (const child of element.childNodes) passed.add(child as HTMLElement);
    }
  }
  return undefined;
}

export const contentStartsEarly: Check = {
  rule: 'content-starts-early',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const found = startOf(root);
    if (found === undefined) {
      return {
        status: 'skip',
        message: 'no <main>, <article>, <h1> or paragraph of text to take as the start of the content',
      };
    }
    const { start, guessed } = found;
    const all = lengthOf(pageText(root));
    // the text is read from the body, so nothing comes before it or what holds it
    const before = ['html', 'body'].includes(tagOf(start)) ? 0
      : lengthOf(pageText(root, undefined, (element) => element === start));
    const message = `${before} of ${all} characters of text come before the content at <${tagOf(start)}>`;
    if (before > MANY && before > all * MOST) return { status: guessed ? 'warn' : 'fail', message };
    const [position] = start.range;
    if (position >= LATE) {
      return { status: 'warn', message: `${message}, which starts ${position} characters into the HTML` };
    }
    return { status: before <= FEW || before <= all * SMALL_SHARE ? 'pass' : 'warn', message };
  },
};
