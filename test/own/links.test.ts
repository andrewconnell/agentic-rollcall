import { describe, expect, it } from 'vitest';
import { evenly, webAddresses } from '../../src/own/links.ts';

describe('webAddresses', () => {
  it('resolves http(s) addresses, without fragments and repeats', () => {
    const addresses = ['b', '/c#x', '/c#y', 'https://b.test/z', 'mailto:a@a.test', 'http://[', '#d'];
    expect(webAddresses(addresses, 'https://a.test/docs/a')).toEqual([
      'https://a.test/docs/b', 'https://a.test/c', 'https://b.test/z', 'https://a.test/docs/a',
    ]);
  });
});

describe('evenly', () => {
  it.each([
    [[1, 2, 3], 3, [1, 2, 3]],
    [[1, 2, 3, 4], 2, [1, 3]],
    [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 4, [0, 2, 5, 7]],
    [[], 5, []],
  ])('of %j takes %i', (items, limit, taken) => {
    expect(evenly(items, limit)).toEqual(taken);
  });
});
