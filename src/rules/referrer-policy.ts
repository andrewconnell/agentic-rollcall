import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';

const NAME = 'Referrer-Policy';
const POLICIES = new Set([
  'no-referrer', 'no-referrer-when-downgrade', 'same-origin', 'origin', 'strict-origin',
  'origin-when-cross-origin', 'strict-origin-when-cross-origin', 'unsafe-url',
]);

export const referrerPolicy: Check = {
  rule: 'referrer-policy',
  judges: 'site',
  async run(ctx) {
    const { url, headers } = await homeHeaders(ctx);
    const value = headers.get(NAME);
    if (value === null) return { status: 'fail', message: `${url} sends no ${NAME} header` };
    const found = `${url} sends ${headerAsFound(NAME, value)}`;
    // as a browser reads it: the last value it knows is the one in force
    const policy = value.split(',').map((token) => token.trim().toLowerCase())
      .findLast((token) => POLICIES.has(token));
    if (policy === undefined) return { status: 'fail', message: `${found}, which names no known policy` };
    return policy === 'unsafe-url'
      ? { status: 'fail', message: `${found}, which passes on the whole address as unsafe-url` }
      : { status: 'pass', message: found };
  },
};
