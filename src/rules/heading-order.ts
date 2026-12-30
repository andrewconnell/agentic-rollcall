import type { HTMLElement } from 'node-html-parser';
import { cut, elements, isBlock, oneLine, pageHtml, tagOf, visibleText, type Check } from '../own/check.ts';

// its own text: a heading left open holds the blocks that follow it. One that
// holds its text in a block is named by all of it
function textOf(heading: HTMLElement): string {
  const own = oneLine(visibleText(heading, { ends: (inner) => isBlock(inner) && tagOf(inner) !== 'br' }));
  return cut(own || oneLine(visibleText(heading)));
}

export const headingOrder: Check = {
  rule: 'heading-order',
  judges: 'page',
  async run(page) {
    const headings = elements(pageHtml(page))
      .filter((element) => /^h[1-6]$/.test(tagOf(element)))
      .map((element) => ({ element, level: Number(tagOf(element)[1]) }));
    const [first, second, ...more] = headings.filter(({ level }) => level === 1);
    if (first === undefined) return { status: 'fail', message: 'the page has no <h1>' };
    if (second !== undefined) {
      return {
        status: 'warn',
        message: `the page has ${more.length + 2} <h1> elements, the second "${textOf(second.element)}"`,
      };
    }
    const skipped = headings.findIndex(({ level }, index) => index > 0 && level > headings[index - 1]!.level + 1);
    if (skipped === -1) return { status: 'pass', message: 'one <h1>, and no heading level is skipped' };
    const { element, level } = headings[skipped]!;
    return {
      status: 'warn',
      message: `an <h${level}> "${textOf(element)}" follows an <h${headings[skipped - 1]!.level}>`,
    };
  },
};
