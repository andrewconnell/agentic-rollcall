// The terms of the Machine Payments Protocol in `/openapi.json`. A site that
// charges by another protocol only is not failed here.
import type { Check } from '../own/check.ts';
import { neverAsked, readCharges } from '../own/charges.ts';

export const mpp: Check = {
  rule: 'mpp',
  judges: 'site',
  async run(ctx) {
    const { paywalls, document, operations, unread, leftOut } = await readCharges(ctx);
    const complete = operations.filter(({ protocols }) => protocols.mpp === 'complete');
    const stated = complete.filter(({ declares402 }) => declares402);
    if (stated.length > 0) {
      return {
        status: 'pass',
        message: `${document.url} states MPP terms and a 402 for paid operations: ${stated.length}, `
          + `the first ${stated[0]!.name}`,
      };
    }
    if (complete.length > 0) {
      return { status: 'warn', message: `${document.url}: ${complete[0]!.name} has MPP terms but its responses declare no 402` };
    }
    const noSign = { status: 'skip' as const, message: 'the site charges, but shows no sign of charging by MPP' };
    const asks = paywalls.find((paywall) => paywall.mpp);
    // x402 alone: a document that cannot be read, or a price with no protocol, says nothing of MPP
    if (asks === undefined && paywalls.some((paywall) => paywall.x402 === 'terms')
      && !operations.some(({ offers }) => offers)) return noSign;
    const offered = operations.find(({ protocols }) => protocols.mpp === 'incomplete');
    if (offered !== undefined) {
      return { status: 'warn', message: `${document.url}: ${offered.name}: ${offered.fault}` };
    }
    if (unread !== null) throw new Error(unread);
    // the answer of an operation that was not asked could be the one that asks by MPP
    if (asks === undefined && leftOut !== null) return { status: 'skip', message: neverAsked(leftOut) };

    // a 402 without known terms can be a host's notice or a declined card
    const charges = paywalls.some((paywall) => paywall.x402 === 'terms' || paywall.mpp)
      || operations.some(({ priced }) => priced);
    if (!charges) return { status: 'skip', message: 'no sign that the site charges for requests' };
    if (document.unsure) {
      return {
        status: 'warn', message: `${document.url} ${document.none}, so its MPP terms cannot be read, though the site charges`,
      };
    }
    if (asks === undefined) return noSign;
    return {
      status: 'fail',
      message: `${asks.url} asks for payment by MPP, but ${document.url} ${document.none ?? 'states no MPP terms'}`,
    };
  },
};
