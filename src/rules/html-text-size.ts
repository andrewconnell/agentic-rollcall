import { lengthOf, pageHtml, pageText, type Check } from '../own/check.ts';

const FITS = 50_000;           // characters
const TOO_MANY = 100_000;

export const htmlTextSize: Check = {
  rule: 'html-text-size',
  judges: 'page',
  async run(page) {
    const length = lengthOf(pageText(pageHtml(page)));
    const found = `the page holds ${length} characters of text`;
    if (length <= FITS) return { status: 'pass', message: found };
    return length <= TOO_MANY
      ? { status: 'warn', message: `${found}, more than ${FITS}` }
      : { status: 'fail', message: `${found}, more than ${TOO_MANY}` };
  },
};
