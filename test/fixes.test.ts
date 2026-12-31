import { describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog.ts';
import { loadFixes } from '../src/fixes.ts';

describe('loadFixes', () => {
  it('has entries only for rules of the catalog', () => {
    const ids = new Set(loadCatalog().rules.map((rule) => rule.id));
    const keys = Object.keys(loadFixes());
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.filter((key) => !ids.has(key))).toEqual([]);
  });

  it('gives the two parts of an entry', () => {
    const entry = loadFixes().hsts;
    expect(entry?.fix).not.toBe('');
    expect(entry?.check).not.toBe('');
  });
});
