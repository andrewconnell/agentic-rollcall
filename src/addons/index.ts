// The add-ons, and the one way to run those that a config file names.
// Nothing here rejects, so that no add-on can fail a run.
import type { OwnOptions } from '../own/config.ts';
import { withinSeconds } from '../own/fetcher.ts';
import { isPrivateHost } from '../own/local.ts';
import { ADDON_IDS, type AddonId, type Deps } from '../types.ts';
import type { Addon, AddonOptions, AddonRun, ReadEnv } from './addon.ts';
import { ahrefs } from './ahrefs.ts';
import { readKey } from './request.ts';

export type Addons = { [K in AddonId]: Addon<K> };
export const ADDONS: Addons = { ahrefs };

export type AddonResult = AddonRun & { addon: AddonId };

// For an add-on that never settles. It is longer than the limit of an
// add-on's own request, whose reason says more.
const LIMIT_SECONDS = 60;

const unavailable = (reason: string): AddonRun => ({ available: false, reason });

async function runAddon<K extends AddonId>(
  addon: Addon<K>, options: AddonOptions[K], { site, local }: Pick<OwnOptions, 'site' | 'local'>,
  deps: Deps, readEnv: ReadEnv,
): Promise<AddonRun> {
  // its data is about the deployed site, and a scan of a local build must not use up what it costs
  if (local || isPrivateHost(new URL(site).hostname)) return unavailable('needs the public site');
  const secrets = new Map<string, string>();
  for (const name of addon.secrets) {
    const secret = readKey(name, readEnv);
    if ('reason' in secret) return unavailable(secret.reason);
    secrets.set(name, secret.key);
  }
  // an add-on that sends a URL of the site needs another line here
  deps.log(`${addon.id}: calling ${addon.hosts.join(', ')} for ${addon.title}'s own data; no URL of the site is sent`);

  // never rejects; what an add-on throws may quote a secret, and is dropped
  const work = async (): Promise<AddonRun> => {
    try {
      return await addon.run({ site }, options, deps, (name) => secrets.get(name));
    } catch {
      return unavailable('unexpected error');
    }
  };
  const late = `no result within the ${LIMIT_SECONDS} second limit`;
  try {
    return await withinSeconds(LIMIT_SECONDS, late, deps.startTimer, work);
  } catch {
    return unavailable(late);
  }
}

/** Runs the add-ons that `own` names, all at the same time. Never rejects; the results are in the order of ADDON_IDS. */
export function runAddons(
  own: Pick<OwnOptions, 'site' | 'local' | 'addons'>, deps: Deps, readEnv: ReadEnv, addons: Addons = ADDONS,
): Promise<AddonResult[]> {
  return Promise.all(ADDON_IDS.flatMap((id) => {
    const options = own.addons[id];
    if (options === undefined) return [];
    // a log or a reader of secrets that throws is no reason to reject either
    return [runAddon(addons[id], options, own, deps, readEnv).catch(() => unavailable('unexpected error')).then((result): AddonResult => {
      try {
        if (!result.available) deps.log(`${id}: unavailable: ${result.reason}`);
        else if (result.note !== undefined) deps.log(`${id}: note: ${result.note}`);
      } catch {
        // the report says the same
      }
      return { addon: id, ...result };
    })];
  }));
}
