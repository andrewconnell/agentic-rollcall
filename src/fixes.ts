// How to fix a rule, from the entries in catalog/fixes/. `npm run build`
// writes the imported file from them, so only the two parts that are about
// somebody else's site reach the bundles.
import fixes from '../catalog/fixes.generated.json' with { type: 'json' };

export interface FixEntry {
  fix: string;
  check: string;
}

/** By rule id. A rule need not have an entry. */
export type FixEntries = Readonly<Partial<Record<string, FixEntry>>>;

export function loadFixes(): FixEntries {
  return fixes;
}
