// What an add-on is: an optional source of findings beside the own scanner.
// It never changes a verdict and never fails a run. Types only.
import type { AddonFinding, AddonId, Deps } from '../types.ts';

/** What the config file says to each add-on; one member for each AddonId. */
export interface AddonOptions { ahrefs: { project: number } }
export type AddonChoices = Partial<AddonOptions>;       // the add-ons that a config file names
export interface AddonTarget { site: string }           // an origin with a trailing slash
export type ReadEnv = (name: string) => string | undefined;
export type AddonRun =
  // `asOf`: what the data is the state of. `note`: why no or few findings may not mean a clean site, as
  // one or more of NOTES in `request.ts`, joined by '; '
  | { available: true; asOf: string; findings: AddonFinding[]; note?: string }
  // `reason`: never the text of a caught error. `status`: of the service's refusal, said when the reason must not be
  | { available: false; reason: string; status?: number };
export interface Addon<K extends AddonId> {
  id: K;
  title: string;
  secrets: string[];          // names of environment variables, each required
  hosts: string[];            // every host it calls, for the run log
  /** Throws Error that starts with `where`. */
  parseOptions(value: unknown, where: string): AddonOptions[K];
  run(target: AddonTarget, options: AddonOptions[K], deps: Deps, env: ReadEnv): Promise<AddonRun>;
}
