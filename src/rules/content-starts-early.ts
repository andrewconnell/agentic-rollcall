// How much a reader takes in before the content, such as long menus.
import type { HTMLElement } from 'node-html-parser';
import { elements, lengthOf, pageHtml, pageText, roleOf, tagOf, visibleText, type Check } from '../own/check.ts';

const FEW = 2_000;             // characters of text before the content
const SMALL_SHARE = 0.1;       // of all text
const MANY = 10_000;
const MOST = 0.5;
const LATE = 100_000;          // characters into the HTML
const PARAGRAPH = 80;          // characters that make a <p> content
// a paragraph in one of these belongs to what is around the content
const AROUND = new Set(['nav', 'header', 'footer', 'aside']);

function startOf(root: HTMLElement): HTMLElement | undefined {
  // Elements under which no <p> is a start: those around the content, and
  // those in a paragraph already found short. A parent comes before its
  // children, so one mark on each child reaches all under it.
  const passed = new Set<HTMLElement>();
  return elements(root).find((element) => {
    const tag = tagOf(element);
    if (tag === 'main' || tag === 'article' || tag === 'h1' || roleOf(element) === 'main') return true;
    const inside = passed.has(element);
    if (!inside && tag === 'p' && lengthOf(visibleText(element)) >= PARAGRAPH) return true;
    if (inside || tag === 'p' || AROUND.has(tag)) {
      for (const child of element.childNodes) passed.add(child as HTMLElement);
    }
    return false;
  });
}

export const contentStartsEarly: Check = {
  rule: 'content-starts-early',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const start = startOf(root);
    if (start === undefined) {
      return {
        status: 'skip',
        message: 'no <main>, <article>, <h1> or paragraph of text to take as the start of the content',
      };
    }
    const all = lengthOf(pageText(root));
    // the body is where the text is read from, so nothing comes before it
    const before = tagOf(start) === 'body' ? 0
      : lengthOf(pageText(root, undefined, (element) => element === start));
    const found = `${before} of ${all} characters of text come before the content at <${tagOf(start)}>`;
    if (before > MANY && before > all * MOST) return { status: 'fail', message: found };
    const [position] = start.range;
    if (position >= LATE) {
      return { status: 'warn', message: `${found}, which starts ${position} characters into the HTML` };
    }
    return { status: before <= FEW || before <= all * SMALL_SHARE ? 'pass' : 'warn', message: found };
  },
};
