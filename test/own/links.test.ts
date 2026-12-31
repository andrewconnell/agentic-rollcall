import { describe, expect, it } from 'vitest';
import { parseHtml } from '../../src/own/check.ts';
import { evenly, headerLinks, pageLinks, plainAddress, relLinks, webAddresses } from '../../src/own/links.ts';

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

describe('pageLinks', () => {
  it('gives the links to other pages and to parts of this one', () => {
    const root = parseHtml('<a href="/Our-Prices.html#top">See <b>Prices</b></a><a href="#Get_Help">Help</a><a href="/">Home</a>'
      + '<a href="mailto:a@a.test">Mail</a><a href="http://[">Bad</a><a>None</a><nav><a href="/a%ZZ">A</a></nav>');
    expect(pageLinks(root, new URL('https://a.test/'))).toEqual({
      pages: [
        { url: new URL('https://a.test/Our-Prices.html'), text: 'see prices', segment: 'our prices', frame: false },
        { url: new URL('https://a.test/a%ZZ'), text: 'a', segment: 'a%zz', frame: true },
      ],
      sections: [{ text: 'help', name: 'get help', hash: '#Get_Help' }],
      direct: true,
    });
  });
});

describe('headerLinks', () => {
  it('resolves each target, and leaves out what is no URL', () => {
    const value = '</a>; rel="Service-Desc"; type="Application/JSON", </b,c;d>; title="x, y; z"; rel="x y", <http://[>; rel=z';
    expect(headerLinks(value, 'https://a.test/docs/')).toEqual([
      { url: 'https://a.test/a', rels: ['service-desc'], type: 'application/json' },
      { url: 'https://a.test/b,c;d', rels: ['x', 'y'], type: '' },
    ]);
  });
});

describe('relLinks', () => {
  const url = 'https://a.test/en/';
  const read = (html: string, headers: Record<string, string> = {}) => relLinks({
    url, root: parseHtml(html),
    response: {
      url, finalUrl: url, status: 200, headers: new Headers(headers), body: html, bytes: 0, truncated: false, redirects: [], waited: 0,
    },
  });

  it('gives those of the header, then the elements wherever they are', () => {
    expect(read('<head><link rel="AI-Catalog x" type=" Text/Plain " href=" c.json "></head><body><link href="/d"></body>',
      { link: '<h>; rel=next' })).toEqual([
      { url: 'https://a.test/en/h', rels: ['next'], type: '' },
      { url: 'https://a.test/en/c.json', rels: ['ai-catalog', 'x'], type: 'text/plain' },
      { url: 'https://a.test/d', rels: [], type: '' },
    ]);
  });

  it('passes over an element without an address that can be read', () => {
    expect(read('<link rel="a"><link rel="a" href=" "><link rel="a" href="http://["><a rel="a" href="/x">x</a>')).toEqual([]);
  });
});

it('compares addresses without their fragment and closing slash', () => {
  expect(plainAddress('https://a.test/b/#c/d')).toBe('https://a.test/b');
  expect(plainAddress('https://a.test/b')).toBe('https://a.test/b');
});
