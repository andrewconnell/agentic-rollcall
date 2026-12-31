import { describe, expect, it } from 'vitest';
import { readLinkHeader } from '../../src/own/link-header.ts';

const link = (target: string, rels: string[] = [], type = '') => ({ target, rels, type });

describe('readLinkHeader', () => {
  it.each([
    ['<a,b>; rel="x y"; title="p, q; r"', [link('a,b', ['x', 'y'])]],
    ['<a>; REL=next', [link('a', ['next'])]],
    ['<a>; rel=next; rel=prev', [link('a', ['next'])]],
    ['<a>', [link('a')]],
    ['</a;b>;rel = "Alternate" ; type="Text/Markdown" , <c>; rel=next', [link('/a;b', ['alternate'], 'text/markdown'), link('c', ['next'])]],
    ['<a>; title="x \\" , <b>"; rel=next', [link('a', ['next'])]],
    ['<a>; crossorigin; rel=next', [link('a', ['next'])]],
    ['<a>; rel="next" x, <b>', [link('a', ['next']), link('b')]],
    ['b; rel="x, <y>", <a>; rel=next', [link('a', ['next'])]],
    ['<a>; rel=next, <b; rel=prev', [link('a', ['next'])]],
    ['<a>; rel=next; title="b, <c>; rel=prev', [link('a', ['next'])]],
    ['<a>; rel="next', [link('a', ['next'])]],
    ['', []],
    [' , ', []],
  ])('reads %j', (value, links) => {
    expect(readLinkHeader(value)).toEqual(links);
  });

  it.each([',', '<', '<a>', '<a>,', '"', '=', '<a>;"', ' ', 'a '])('reads many %j quickly', (part) => {
    const start = Date.now();
    readLinkHeader(part.repeat(100_000));
    readLinkHeader(`<a>;${part.repeat(100_000)}`);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
