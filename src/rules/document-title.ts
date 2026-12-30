import { cut, elements, oneLine, pageHtml, tagOf, visibleText, type Check } from '../own/check.ts';

export const documentTitle: Check = {
  rule: 'document-title',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const head = elements(root).find((element) => tagOf(element) === 'head');
    // an svg has titles of its own; an unclosed head holds the body
    const titles = elements(head ?? root, (element) => tagOf(element) === 'svg'
      || (head !== undefined && tagOf(element) === 'body'))
      .filter((element) => tagOf(element) === 'title');
    if (titles.length === 0) return { status: 'fail', message: 'the page has no <title>' };
    // a title holds only text: any element in it came from a tag left open
    const texts = titles.map((title) => oneLine(visibleText(title, { ends: () => true })));
    const text = texts.find((each) => each !== '');
    if (text === undefined) return { status: 'fail', message: 'the <title> is empty' };
    return titles.length === 1
      ? { status: 'pass', message: `the title is "${cut(text)}"` }
      : { status: 'warn', message: `the page has ${titles.length} <title> elements, the first "${cut(text)}"` };
  },
};
