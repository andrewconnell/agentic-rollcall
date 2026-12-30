import { describe, expect, it } from 'vitest';
import { compilePattern } from '../../src/own/patterns.ts';

describe('compilePattern', () => {
  it.each<[string, string, boolean]>([
    ['/blog/**', '/blog/a/b', true],
    ['/blog/**', '/blogs', false],
    ['/blog/*', '/blog/a', true],
    ['/blog/*', '/blog/a/b', false],
    ['/pricing', '/pricing', true],
    ['/pricing', '/pricing/eu', false],
    ['/pricing', '/en/pricing', false],
    ['/a.b', '/axb', false],
    ['/(x)+?', '/(x)+?', true],
    ['/^\\/docs\\/v[0-9]+\\//', '/docs/v2/x', true],
    ['/^\\/docs\\/v[0-9]+\\//', '/docs/vx/x', false],
    ['/draft/', '/a/draft-1', true],
    ['//', '//', true],
    ['//', '/a', false],
  ])('%s against %s: %s', (pattern, path, expected) => {
    expect(compilePattern(pattern)(path)).toBe(expected);
  });

  it('throws on a regular expression that does not compile', () => {
    expect(() => compilePattern('/(/')).toThrow(Error);
  });
});
