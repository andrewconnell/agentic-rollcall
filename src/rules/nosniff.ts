import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';

const NAME = 'X-Content-Type-Options';

export const nosniff: Check = {
  rule: 'nosniff',
  judges: 'site',
  async run(ctx) {
    const { url, headers } = await homeHeaders(ctx);
    const value = headers.get(NAME);
    if (value === null) return { status: 'fail', message: `${url} sends no ${NAME} header` };
    const found = `${url} sends ${headerAsFound(NAME, value)}`;
    // the Fetch standard heeds the first of several values
    return value.split(',')[0]!.trim().toLowerCase() === 'nosniff'
      ? { status: 'pass', message: found }
      : { status: 'fail', message: `${found}, not nosniff` };
  },
};
