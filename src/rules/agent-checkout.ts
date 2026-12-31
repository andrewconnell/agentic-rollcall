// One way for an agent to pay, from what the other payment rules read. It never
// fails: a store can take an assistant's orders by an agreement with a platform,
// which leaves no public trace.
import { reasonOf, type Check, type Finding, type SiteContext } from '../own/check.ts';
import { readCharges } from '../own/charges.ts';
import {
  acpServices, ap2Extension, hasAp2Mandate, NO_STORE, readAcp, readAgentCard, readUcp, storeSigns, ucpCapabilities,
  type Published,
} from '../own/commerce.ts';

const isCheckout = (name: string): boolean => name.slice(name.lastIndexOf('.') + 1).toLowerCase() === 'checkout';

// the first way, asking for no more than is needed to find it; throws when none is found and something was not read
async function wayToPay(ctx: SiteContext): Promise<string | null> {
  let failure: string | null = null;
  const read = async (file: (ctx: SiteContext) => Promise<Published>) => {
    try {
      const found = await file(ctx);
      return 'json' in found ? found : null;
    } catch (error) {
      failure ??= reasonOf(error);
      return null;
    }
  };

  const ucp = await read(readUcp);
  if (ucp !== null && ucpCapabilities(ucp.json).some(isCheckout)) return `${ucp.url} has a checkout capability`;
  const acp = await read(readAcp);
  if (acp !== null && acpServices(acp.json).some(isCheckout)) return `${acp.url} has a checkout service`;
  if (ucp !== null && hasAp2Mandate(ucp.json)) return `${ucp.url} has the AP2 mandate capability`;
  const card = await read(readAgentCard);
  const ap2 = card === null ? null : ap2Extension(card.json);
  if (ap2 !== null && (ap2.roles === null || ap2.roles.some((role) => role.toLowerCase() === 'merchant'))) {
    return `${card!.url} declares AP2 for a merchant`;
  }

  const { paywalls, document, operations, unread } = await readCharges(ctx);
  const paywall = paywalls.find(({ x402, mpp }) => x402 === 'terms' || mpp);
  if (paywall !== undefined) return `${paywall.url} answers 402 with payment terms`;
  const paid = operations.find(({ protocols }) => protocols.x402 || protocols.mpp === 'complete');
  if (paid !== undefined) return `${document.url} states payment terms for ${paid.name}`;

  failure ??= unread;
  if (failure !== null) throw new Error(failure);
  return null;
}

export const agentCheckout: Check = {
  rule: 'agent-checkout',
  judges: 'site',
  async run(ctx): Promise<Finding> {
    const way = await wayToPay(ctx);
    if (way !== null) return { status: 'pass', message: way };
    if (await storeSigns(ctx) === null) return { status: 'skip', message: NO_STORE };
    return {
      status: 'warn',
      message: 'no public sign that an agent can pay: no UCP, ACP or AP2 checkout and no x402 or MPP terms',
    };
  },
};
