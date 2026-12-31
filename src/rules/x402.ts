// x402 has no discovery file: a site shows it by answering 402 with its terms,
// or by naming it in `/openapi.json`. No request carries a payment. A site that
// charges by MPP instead is not failed here, so this check never fails.
import type { Check } from '../own/check.ts';
import { unjudged, readCharges } from '../own/charges.ts';

export const x402: Check = {
  rule: 'x402',
  judges: 'site',
  async run(ctx) {
    const { paywalls, document, operations, unread, leftOut } = await readCharges(ctx);
    const terms = paywalls.find((paywall) => paywall.x402 === 'terms');
    if (terms !== undefined) {
      return { status: 'pass', message: `${terms.url} answers 402 with x402 payment terms` };
    }
    const incomplete = paywalls.find((paywall) => paywall.x402 === 'incomplete');
    if (incomplete !== undefined) {
      return { status: 'warn', message: `${incomplete.url} answers 402 with x402 payment terms that are incomplete` };
    }
    // the terms may be in what was not read
    if (unread !== null) throw new Error(unread);

    const named = operations.filter(({ protocols }) => protocols.x402);
    if (named.length > 0) {
      const asked = named.find(({ answer }) => answer !== null);
      // an operation that was left out does not take away what another one shows
      const other = named.find((operation) => operation.leftOut === null);
      if (other === undefined) return { status: 'skip', message: unjudged(`${named[0]!.name} ${named[0]!.leftOut}`) };
      if (asked === undefined) {
        return {
          status: 'pass',
          message: `${document.url} names x402 for ${other.name}; no such operation could be asked with a GET`,
        };
      }
      const status = typeof asked.answer === 'number' ? asked.answer : 402;
      return {
        status: 'warn',
        message: `${document.url} names x402, but ${asked.name} answered ${status} without x402 terms`,
      };
    }

    if (leftOut !== null) return { status: 'skip', message: unjudged(leftOut) };

    const byMpp = (why: string) => ({ status: 'skip' as const, message: `the site charges by MPP, not x402: ${why}` });
    const mpp = paywalls.find((paywall) => paywall.mpp);
    if (mpp !== undefined) return byMpp(`${mpp.url} asks for payment by MPP`);
    const unknown = paywalls[0];
    if (unknown !== undefined) return { status: 'warn', message: `${unknown.url} answers 402 without known payment terms` };
    if (operations.some(({ protocols }) => protocols.mpp === 'complete')) return byMpp(`${document.url} states MPP terms only`);
    return { status: 'skip', message: 'no request asked for payment' };
  },
};
