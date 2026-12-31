// The add-ons, and the one way to run those that a config file names.
// Nothing here rejects, so that no add-on can fail a run.
import type { OwnOptions } from '../own/config.ts';
import { withinSeconds } from '../own/fetcher.ts';
import { isPrivateHost, leadsTo } from '../own/local.ts';
import { shorten } from '../render/markdown.ts';
import { ADDON_IDS, type AddonFinding, type AddonId, type Deps } from '../types.ts';
import type { Addon, AddonOptions, AddonRun, ReadEnv } from './addon.ts';
import { ahrefs } from './ahrefs.ts';
import { keyFinder, NOTES, readKey, refusedWords } from './request.ts';

export type Addons = { [K in AddonId]: Addon<K> };
export const ADDONS: Addons = { ahrefs };

export type AddonResult = AddonRun & { addon: AddonId };

// For an add-on that never settles, the resolving of the site's name included. It is longer than the limit of an
// add-on's own request, whose reason says more.
const LIMIT_SECONDS = 60;

const unavailable = (reason: string): AddonRun => ({ available: false, reason });

// The one way out for what an add-on gives: each text is cut, and none that
// holds a secret is kept. It takes the fields that it knows, so nothing else
// passes. What is left out is said, so that it does not read as a clean site.
function checked(run: AddonRun, holdsKey: (text: string) => boolean): AddonRun {
  let dropped = false;
  const kept = (text: string): string | null => {
    if (!holdsKey(text)) return shorten(text);
    dropped = true;
    return null;
  };
  if (!run.available) {
    // the status is a number of three digits, so it tells nothing of a key
    const { reason, status } = run;
    const known = Number.isInteger(status) && status! >= 100 && status! <= 599;
    return unavailable(kept(reason) ?? (known ? refusedWords(status!) : 'the reason held the key and is left out'));
  }
  const findings = run.findings.flatMap((finding): AddonFinding[] => {
    const [id, message, countField] = [kept(finding.id), kept(finding.message), kept(finding.countField)];
    if (id === null || message === null || countField === null) return [];
    const level = finding.level === null ? null : kept(finding.level);
    // pieces too short to be found alone can stand side by side in one row
    if (kept([id, message, level, countField].filter((text) => text !== null).join(' ')) === null) return [];
    return [{ id, message, level, count: finding.count, countField }];
  });
  const asOf = kept(run.asOf) ?? 'as of a time that is not known';
  const said = run.note === undefined ? null : kept(run.note);
  const notes = [...(said === null ? [] : [said]), ...(dropped ? [NOTES.heldKey] : [])];
  return { available: true, asOf, findings, ...(notes.length > 0 && { note: notes.join('; ') }) };
}

async function runAddon<K extends AddonId>(
  addon: Addon<K>, options: AddonOptions[K], { site, local }: Pick<OwnOptions, 'site' | 'local'>,
  deps: Deps, readEnv: ReadEnv,
): Promise<AddonRun> {
  const work = async (signal: AbortSignal): Promise<AddonRun> => {
    // its data is about the deployed site, and a scan of a local build must not use up what it costs
    const { hostname } = new URL(site);
    if (local || isPrivateHost(hostname) || await leadsTo(hostname, deps.resolve) === 'private') {
      return unavailable('needs the public site');
    }
    signal.throwIfAborted();        // the run may have given up on the name
    const secrets = new Map<string, string>();
    for (const name of addon.secrets) {
      const secret = readKey(name, readEnv);
      if ('reason' in secret) return unavailable(secret.reason);
      secrets.set(name, secret.key);
    }
    const finders = [...secrets.values()].map(keyFinder);
    const holdsKey = (text: string): boolean => finders.some((holds) => holds(text));
    const log = (line: string): void => deps.log(holdsKey(line) ? `${addon.id}: a line that held the key is left out` : line);
    // an add-on that sends a URL of the site needs another line here
    deps.log(`${addon.id}: calling ${addon.hosts.join(', ')} for ${addon.title}'s own data; no URL of the site is sent`);
    return checked(await addon.run({ site }, options, { ...deps, log }, (name) => secrets.get(name)), holdsKey);
  };
  const late = `no result within the ${LIMIT_SECONDS} second limit`;
  try {
    return await withinSeconds(LIMIT_SECONDS, late, deps.startTimer, async (signal) => {
      try {
        return await work(signal);
      } catch {
        return unavailable('unexpected error');       // what was thrown may quote a secret, and is dropped
      }
    });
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
    return [runAddon(addons[id], options, own, deps, readEnv).then((result): AddonResult => {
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
