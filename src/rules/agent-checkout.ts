// One way for an agent to pay, from what the other payment rules read. It never
// fails: a store can take an assistant's orders by an agreement with a platform,
// which leaves no public trace.
import { type Check, type Finding, type SiteContext } from '../own/check.ts';
import { unjudged, readCharges } from '../own/charges.ts';
import {
  acpServices, ap2Extensions, hasAp2Mandate, NO_STORE, readAcp, readAgentCard, readUcp, storeSigns, ucpCapabilities,
  type Published,
} from '../own/commerce.ts';

const isCheckout = (name: string): boolean => name.slice(name.lastIndexOf('.') + 1).toLowerCase() === 'checkout';

const found = (message: string): Finding => ({ status: 'pass', message });

// The first way, asking for no more than is needed to find it, or a skip when only an operation that is never
// asked could give one. Null when there is none; throws when none is found and something was not read.
async function wayToPay(ctx: SiteContext): Promise<Finding | null> {
  let failure: { error: unknown } | null = null;
  const read = async (file: (ctx: SiteContext) => Promise<Published>) => {
    try {
      const found = await file(ctx);
      return 'json' in found ? found : null;
    } catch (error) {
      failure ??= { error };
      return null;
    }
  };

  const ucp = await read(readUcp);
  if (ucp !== null && ucpCapabilities(ucp.json).some(isCheckout)) return found(`${ucp.url} has a checkout capability`);
  const acp = await read(readAcp);
  if (acp !== null && acpServices(acp.json).some(isCheckout)) return found(`${acp.url} has a checkout service`);
  if (ucp !== null && hasAp2Mandate(ucp.json)) return found(`${ucp.url} has the AP2 mandate capability`);
  const card = await read(readAgentCard);
  const merchant = card !== null && ap2Extensions(card.json).some(({ roles, broken }) =>
    !broken && (roles === null || roles.some((role) => role.toLowerCase() === 'merchant')));
  if (merchant) {
    return found(`${card.url} declares AP2 for a merchant`);
  }

  const { paywalls, document, operations, unread, leftOut } = await readCharges(ctx);
  const paywall = paywalls.find(({ x402, mpp }) => x402 === 'terms' || mpp);
  if (paywall !== undefined) return found(`${paywall.url} answers 402 with payment terms`);
  const paid = operations.find(({ protocols }) => protocols.x402 || protocols.mpp === 'complete');
  if (paid !== undefined) return found(`${document.url} states payment terms for ${paid.name}`);

  if (failure !== null) throw (failure as { error: unknown }).error;
  if (unread !== null) throw new Error(unread);
  return leftOut === null ? null : { status: 'skip', message: unjudged(leftOut) };
}

export const agentCheckout: Check = {
  rule: 'agent-checkout',
  judges: 'site',
  async run(ctx): Promise<Finding> {
    const way = await wayToPay(ctx);
    if (way !== null) return way;
    if (await storeSigns(ctx) === null) return { status: 'skip', message: NO_STORE };
    return {
      status: 'warn',
      message: 'no public sign that an agent can pay: no UCP, ACP or AP2 checkout and no x402 or MPP terms',
    };
  },
};
