import { reasonOf, type Check } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';

// Node's codes for a certificate that it does not accept
const CERTIFICATE = new Set([
  'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'CERT_REVOKED', 'CERT_UNTRUSTED', 'DEPTH_ZERO_SELF_SIGNED_CERT',
  'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_GET_ISSUER_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID',
]);

// the certificate code that a request was rejected with, or null for any other rejection
function certificateCode(error: unknown): string | null {
  const { cause } = error as Error;   // fetch and the fetcher reject with an Error
  if (!(cause instanceof Error) || !('code' in cause)) return null;
  return typeof cause.code === 'string' && CERTIFICATE.has(cause.code) ? cause.code : null;
}

// where an answer leads, also when that was not asked
const endOf = ({ finalUrl, unfollowed }: Fetched): string => unfollowed?.to ?? finalUrl;

export const https: Check = {
  rule: 'https',
  judges: 'site',
  async run({ site, fetcher }) {
    const secure = new URL(site);
    if (secure.protocol !== 'https:') {
      return { status: 'fail', message: `the site is ${site}, which is not encrypted` };
    }
    let finalUrl;
    try {
      finalUrl = endOf(await fetcher.get(site));
    } catch (error) {
      const code = certificateCode(error);
      if (code === null) throw error;
      return { status: 'fail', message: `the certificate met on the way to ${site} is not accepted: ${code}` };
    }
    if (new URL(finalUrl).protocol !== 'https:') {
      return { status: 'fail', message: `${site} redirected to ${finalUrl}, which is not encrypted` };
    }
    const plain = new URL(site);
    plain.protocol = 'http:';
    let answer;
    try {
      answer = await fetcher.get(plain.href);
    } catch (error) {
      return { status: 'warn', message: `${plain.href} did not answer: ${reasonOf(error)}` };
    }
    const end = new URL(endOf(answer));
    if (end.protocol === 'https:') {
      return { status: 'pass', message: `${plain.href} redirected to ${end.href}` };
    }
    return {
      status: 'warn',
      message: end.href === plain.href
        ? `${plain.href} answered ${answer.status} without redirecting to https:`
        : `${plain.href} redirected to ${end.href}, not to https:`,
    };
  },
};
