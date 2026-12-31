// AP2 in the A2A agent card, or in a UCP profile, which the current AP2 text
// points to. A missing card is what `a2a-agent-card` judges.
import { cut, type Check, type SiteContext } from '../own/check.ts';
import {
  ap2Extensions, hasAp2Mandate, NO_STORE, readAgentCard, readUcp, storeSigns, type Published,
} from '../own/commerce.ts';

// a file, or why it could not be read
async function attempt(
  read: (ctx: SiteContext) => Promise<Published>, ctx: SiteContext,
): Promise<{ file: Published } | { error: unknown }> {
  try {
    return { file: await read(ctx) };
  } catch (error) {
    return { error };
  }
}

export const ap2: Check = {
  rule: 'ap2',
  judges: 'site',
  async run(ctx) {
    const card = await attempt(readAgentCard, ctx);
    if ('file' in card && 'json' in card.file) {
      const declared = ap2Extensions(card.file.json).find(({ broken }) => !broken);   // one good entry is enough
      if (declared !== undefined) return { status: 'pass', message: `${card.file.url} declares AP2: ${cut(declared.uri)}` };
    }
    const profile = await attempt(readUcp, ctx);
    if ('file' in profile && 'json' in profile.file && hasAp2Mandate(profile.file.json)) {
      return { status: 'pass', message: `${profile.file.url} has the AP2 mandate capability` };
    }
    if ('error' in card) throw card.error;
    if ('error' in profile) throw profile.error;
    if (!('json' in card.file)) return { status: 'skip', message: 'no A2A agent card, so no store agent to judge' };
    const signs = await storeSigns(ctx);
    const [broken] = ap2Extensions(card.file.json);
    if (broken !== undefined) {
      const fault = `${card.file.url} declares AP2 (${cut(broken.uri)}), but its roles are not a list with a role`;
      return signs === null
        ? { status: 'warn', message: fault } : { status: 'fail', message: `${fault}, and the site is a store: ${signs}` };
    }
    if (signs === null) return { status: 'skip', message: NO_STORE };
    // a store need not support AP2, and its card can be for support only
    return { status: 'warn', message: `${card.file.url} declares no AP2 extension, and the site is a store: ${signs}` };
  },
};
