import { elements, lengthOf, pageHtml, pageText, runs, type Check } from '../own/check.ts';

const ENOUGH = 200;
const EMPTY = 20;          // fewer is a shell for a script to fill, or its "Loading…"

export const serverRenderedContent: Check = {
  rule: 'server-rendered-content',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const length = lengthOf(pageText(root));
    const found = `the HTML has ${length} characters of text`;
    if (length >= ENOUGH) return { status: 'pass', message: found };
    // with no script to run, the little text there is was all sent by the server
    if (!elements(root).some(runs)) {
      return { status: 'pass', message: `${found}; the page is short and has no script` };
    }
    // a short page can be whole although it has a script, such as one for analytics
    return length < EMPTY
      ? { status: 'fail', message: `${found}, fewer than ${EMPTY}` }
      : { status: 'warn', message: `${found}, fewer than ${ENOUGH}` };
  },
};
