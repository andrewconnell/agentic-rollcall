import { elements, oneLine, pageHtml, tagOf, visibleText, type Check } from '../own/check.ts';

const ENOUGH = 200;
const HEAD_ONLY = new Set(['title', 'script', 'style', 'meta', 'link', 'base']);

export const serverRenderedContent: Check = {
  rule: 'server-rendered-content',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const body = elements(root).find((element) => tagOf(element) === 'body');
    // the body and </head> tags are optional: without a body, count all that only a head does not hold
    const text = body === undefined
      ? visibleText(root, { skips: (element) => HEAD_ONLY.has(tagOf(element)) })
        .replace(/<!doctype[^>]*>/i, '')
      : visibleText(body);
    const { length } = oneLine(text);
    const found = `the HTML has ${length} characters of text`;
    return length >= ENOUGH
      ? { status: 'pass', message: found }
      : { status: 'fail', message: `${found}, fewer than ${ENOUGH}` };
  },
};
