import { describe, expect, it } from 'vitest';
import type { OwnOptions } from '../../src/own/config.ts';
import { selectRules } from '../../src/own/select.ts';
import type { Catalog, CatalogRule, Profile, Reach } from '../../src/types.ts';
import { SOURCES } from '../stubs.ts';

function rule(id: string, profiles: CatalogRule['profiles'] = ['base'], reach: Reach = 'local'): CatalogRule {
  return {
    id, title: id, description: id, category: 'c', job: 'job', severity: 'medium', scope: 'site',
    references: [], profiles, reach, judges: 'site', checks: {},
  };
}

const CATALOG: Catalog = {
  version: 2,
  categories: ['c'],
  jobs: [{ id: 'job', title: 'Job' }],
  sources: SOURCES,
  rules: [
    rule('ran'), rule('excluded'), rule('excluded-later'), rule('rendered', ['base'], 'browser'),
    rule('ranked', ['base'], 'hosted'), rule('dns', ['base'], 'public'), rule('unbuilt'),
    rule('article', ['content']), rule('cart', ['ecommerce', 'app']), rule('api', ['docs']),
  ],
};
const UNBUILT = new Set(['unbuilt']);
const hasCheck = (id: string): boolean => !UNBUILT.has(id);

function options(over: Partial<OwnOptions> = {}): OwnOptions {
  return {
    site: 'https://a.test/', profiles: [], dns: [], pages: { list: [], sitemap: null }, exclude: [], addons: {},
    maxPages: 100, local: false, ...over,
  };
}
const select = (over: Partial<OwnOptions> = {}) => selectRules(CATALOG, options(over), hasCheck);
const ids = (rules: CatalogRule[]): string[] => rules.map(({ id }) => id);
const profiles = (...names: Profile[]) => names;

describe('selectRules', () => {
  it('runs the base rules that have a check and can run here', () => {
    const selection = select();
    expect(ids(selection.run)).toEqual(['ran', 'excluded', 'excluded-later', 'dns']);
    expect(selection.notChecked).toEqual([
      { rule: 'rendered', why: 'browser' },
      { rule: 'ranked', why: 'hosted' },
      { rule: 'unbuilt', why: 'no-check' },
    ]);
    expect(selection.leftOut).toBe(3);
    expect(selection.excluded).toEqual([]);
    expect(selection.unusedExclusions).toEqual([]);
  });

  it('adds the rules of each named profile to the base', () => {
    const selection = select({ profiles: profiles('content', 'ecommerce') });
    expect(ids(selection.run)).toEqual(['ran', 'excluded', 'excluded-later', 'dns', 'article', 'cart']);
    expect(selection.leftOut).toBe(1);
  });

  it('takes every rule for all', () => {
    const selection = select({ profiles: 'all' });
    expect(ids(selection.run)).toEqual(['ran', 'excluded', 'excluded-later', 'dns', 'article', 'cart', 'api']);
    expect(selection.leftOut).toBe(0);
  });

  it('does not check a public rule on a local site', () => {
    const selection = select({ local: true });
    expect(ids(selection.run)).not.toContain('dns');
    expect(selection.notChecked).toContainEqual({ rule: 'dns', why: 'public' });
  });

  it('lists exclusions in the order of the file, before any reason not to check', () => {
    const exclude = [
      { rule: 'excluded-later', reason: 'b' },
      { rule: 'article', reason: 'outside' },
      { rule: 'rendered', reason: 'a' },
      { rule: 'excluded', reason: 'c' },
    ];
    const selection = select({ exclude });
    expect(selection.excluded).toEqual([exclude[0], exclude[2], exclude[3]]);
    expect(selection.unusedExclusions).toEqual(['article']);
    expect(ids(selection.run)).toEqual(['ran', 'dns']);
    expect(selection.notChecked.map(({ rule: id }) => id)).toEqual(['ranked', 'unbuilt']);
    expect(selection.leftOut).toBe(3);
  });
});
