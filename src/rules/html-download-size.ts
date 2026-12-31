import { typeOf, type Check } from '../own/check.ts';

const SMALL = 1_000_000;       // bytes

export const htmlDownloadSize: Check = {
  rule: 'html-download-size',
  judges: 'page',
  async run(page) {
    const { bytes } = page.response;
    const found = `the HTML is ${bytes} bytes`;
    return bytes <= SMALL
      ? { status: 'pass', message: found }
      : { status: 'warn', message: `${found}, more than ${SMALL}` };
  },
  async judgeUnread(response, ctx) {
    // only a page of the site that is too large to read: the engine says the rest
    const page = response.status < 400 && typeOf(response) === 'text/html'
      && new URL(response.finalUrl).origin === new URL(ctx.site).origin;
    return page && response.truncated ? { status: 'warn', message: 'the page is larger than 5 MB' } : null;
  },
};
