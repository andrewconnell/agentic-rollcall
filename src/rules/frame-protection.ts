import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';

const CSP = 'Content-Security-Policy';
const XFO = 'X-Frame-Options';

// the sources of each policy's frame-ancestors; several policies are joined by commas
function frameAncestors(value: string): string[][] {
  return value.split(',').flatMap((policy) => {
    const found = policy.split(';').map((part) => part.trim().split(/\s+/))
      .find(([name]) => name!.toLowerCase() === 'frame-ancestors');
    return found === undefined ? [] : [found.slice(1)];
  });
}

export const frameProtection: Check = {
  rule: 'frame-protection',
  judges: 'site',
  async run(ctx) {
    const { url, headers } = await homeHeaders(ctx);
    const policy = headers.get(CSP) ?? '';
    const ancestors = frameAncestors(policy);
    // where a policy has frame-ancestors, browsers leave X-Frame-Options aside
    if (ancestors.length > 0) {
      const found = `${url} sends ${headerAsFound(CSP, policy)}`;
      // every policy is enforced, so one that names its sites is enough
      return ancestors.some((sources) => !sources.includes('*'))
        ? { status: 'pass', message: found }
        : { status: 'fail', message: `${found}, which lets any site frame the page` };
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
