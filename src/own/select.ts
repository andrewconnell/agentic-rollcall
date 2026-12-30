// Which rules of the catalog the own scanner runs, decided once and before
// any request.
import type { Catalog, CatalogRule } from '../types.ts';
import type { Exclusion, OwnOptions } from './config.ts';

export type NotCheckedReason = 'public' | 'browser' | 'hosted' | 'no-check';
export interface Selection {
  run: CatalogRule[];
  excluded: Exclusion[];                                   // in the file's order
  notChecked: Array<{ rule: string; why: NotCheckedReason }>;
  leftOut: number;                                         // rules outside the profiles
  unusedExclusions: string[];                              // excluded, but outside the profiles
}

function inProfiles(rule: CatalogRule, profiles: OwnOptions['profiles']): boolean {
  return profiles === 'all' || rule.profiles.some((name) => name === 'base' || profiles.includes(name));
}

// why a rule of this run cannot be checked, or null when it can
function whyNot(rule: CatalogRule, local: boolean, checked: boolean): NotCheckedReason | null {
  if (rule.reach === 'browser' || rule.reach === 'hosted') return rule.reach;
  if (rule.reach === 'public' && local) return 'public';
  return checked ? null : 'no-check';
}

export function selectRules(
  catalog: Catalog, own: OwnOptions, hasCheck: (ruleId: string) => boolean,
): Selection {
  const applying = catalog.rules.filter((rule) => inProfiles(rule, own.profiles));
  const applies = new Set(applying.map(({ id }) => id));
  const excluded = own.exclude.filter(({ rule }) => applies.has(rule));
  const left = new Set(excluded.map(({ rule }) => rule));

  const run: CatalogRule[] = [];
  const notChecked: Selection['notChecked'] = [];
  for (const rule of applying) {
    if (left.has(rule.id)) continue;
    const why = whyNot(rule, own.local, hasCheck(rule.id));
    if (why === null) run.push(rule);
    else notChecked.push({ rule: rule.id, why });
  }
  return {
    run,
    excluded,
    notChecked,
    leftOut: catalog.rules.length - applying.length,
    unusedExclusions: own.exclude.filter(({ rule }) => !applies.has(rule)).map(({ rule }) => rule),
  };
}
