import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../../src/catalog.ts';
import { CHECKS } from '../../src/rules/index.ts';

describe('CHECKS', () => {
  it('holds each check under its catalog rule, judging what the rule says', () => {
    const rules = new Map(loadCatalog().rules.map((rule) => [rule.id, rule]));
    for (const [id, check] of CHECKS) {
      expect(rules.has(id), id).toBe(true);
      expect({ rule: check.rule, judges: check.judges }).toEqual({ rule: id, judges: rules.get(id)!.judges });
    }
  });

  it('holds the check of every file in src/rules, under the name of the file', () => {
    const files = readdirSync(new URL('../../src/rules', import.meta.url)).filter((file) => file !== 'index.ts');
    expect(files.map((file) => file.replace(/\.ts$/, '')).sort()).toEqual([...CHECKS.keys()].sort());
  });
});
