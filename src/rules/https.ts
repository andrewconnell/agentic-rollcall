import type { Check } from '../own/check.ts';

export const https: Check = {
  rule: 'https',
  judges: 'site',
  async run({ site, fetcher }) {
    const secure = new URL(site);
    if (secure.protocol !== 'https:') {
      return { status: 'fail', message: `the site is ${site}, which is not encrypted` };
    }
    // a certificate that is not accepted rejects this request
    const { finalUrl } = await fetcher.get(site);
    if (new URL(finalUrl).protocol !== 'https:') {
      return { status: 'fail', message: `${site} redirected to ${finalUrl}, which is not encrypted` };
    }
    const plain = new URL(site);
    plain.protocol = 'http:';
    let answer;
    try {
      answer = await fetcher.get(plain.href);
    } catch (error) {
      return { status: 'warn', message: `${plain.href} did not answer: ${(error as Error).message}` };
    }
    const end = new URL(answer.finalUrl);
    if (end.protocol === 'https:' && end.hostname === secure.hostname) {
      return { status: 'pass', message: `${plain.href} redirected to ${end.href}` };
    }
    return {
      status: 'warn',
      message: answer.finalUrl === plain.href
        ? `${plain.href} answered ${answer.status} without redirecting to https: on the same host`
        : `${plain.href} redirected to ${end.href}, not to https: on the same host`,
    };
  },
};
