import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';

const NAME = 'Strict-Transport-Security';
const YEAR = 31536000;

export const hsts: Check = {
  rule: 'hsts',
  judges: 'site',
  async run(ctx) {
    if (new URL(ctx.site).protocol !== 'https:') {
      return { status: 'skip', message: `the site is ${ctx.site}, and browsers heed this header only over https:` };
    }
    const { url, headers } = await homeHeaders(ctx);
    if (new URL(url).protocol !== 'https:') {
      return { status: 'skip', message: `the home page is ${url}, and browsers heed this header only over https:` };
    }
    const value = headers.get(NAME);
    if (value === null) return { status: 'fail', message: `${url} sends no ${NAME} header` };
    const found = `${url} sends ${headerAsFound(NAME, value)}`;
    // RFC 6797 section 8.1: only the first of several headers counts
    const age = /(?:^|;)\s*max-age\s*=\s*"?(\d+)"?\s*(?:;|$)/i.exec(value.split(',')[0]!)?.[1];
    if (age === undefined) return { status: 'fail', message: `${found}, with no max-age` };
    return Number(age) >= YEAR
      ? { status: 'pass', message: found }
      : { status: 'warn', message: `${found}, a max-age under ${YEAR}` };
  },
};
