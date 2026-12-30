import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';
import { directives } from './content-security-policy.ts';

const CSP = 'Content-Security-Policy';
const XFO = 'X-Frame-Options';

export const frameProtection: Check = {
  rule: 'frame-protection',
  judges: 'site',
  async run(ctx) {
    const { url, headers } = await homeHeaders(ctx);
    const policy = headers.get(CSP) ?? '';
    if (directives(policy).includes('frame-ancestors')) {
      return { status: 'pass', message: `${url} sends ${headerAsFound(CSP, policy)}` };
    }
    const options = headers.get(XFO);
    const without = `no ${CSP} frame-ancestors`;
    if (options === null) return { status: 'fail', message: `${url} sends no ${XFO} header and ${without}` };
    const found = `${url} sends ${headerAsFound(XFO, options)}`;
    return options.split(',').some((value) => /^(deny|sameorigin)$/i.test(value.trim()))
      ? { status: 'pass', message: found }
      : { status: 'fail', message: `${found}, not DENY or SAMEORIGIN, and ${without}` };
  },
};
