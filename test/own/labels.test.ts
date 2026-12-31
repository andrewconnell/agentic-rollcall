import { describe, expect, it } from 'vitest';
import { elements, parseHtml } from '../../src/own/check.ts';
import { labelReader } from '../../src/own/labels.ts';

// the names that the elements with aria-labelledby get, in document order
const names = (html: string) => {
  const all = elements(parseHtml(html));
  const read = labelReader(all);
  return all.filter((element) => element.hasAttribute('aria-labelledby')).map(read);
};
const by = (...ids: string[]) => ids.map((id) => `<i aria-labelledby="${id}"></i>`).join('');

describe('labelReader', () => {
  it('reads the elements that are named, and nothing for one that is not there', () => {
    expect(names(`<p id="a">One  <b>two</b></p><p id="b" aria-label="Three"></p>${by('a b', 'gone')}`))
      .toEqual(['One two Three', '']);
  });

  it('keeps a long name short, however the text is split', () => {
    const [one, many] = names(`<p id="a">${'x'.repeat(500)}</p><p id="b">${'<b>word </b>'.repeat(500)}</p>`
      + by('a', 'b'));
    expect(one).toBe(`${'x'.repeat(200)}...`);
    expect(many).toBe(`${'word '.repeat(40)}...`);
  });

  it('reads past white space to the name', () => {
    expect(names(`<div id="a">${'<i>   \n   </i>'.repeat(500)}Name</div>${by('a')}`)).toEqual(['Name']);
  });

  it('stops resolving when the page has cost too much to read', () => {
    const nested = Array.from({ length: 2_000 }, (_, index) => `<div id="d${index}">`).join('');
    const read = names(`<p id="first">Kept</p>${by('first')}${nested}deep${'</div>'.repeat(2_000)}`
      + `<p id="last">Late</p>${by(...Array.from({ length: 2_000 }, (_, index) => `d${index}`), 'last', 'first')}`);
    expect(read[0]).toBe('Kept');
    expect(read.slice(-2)).toEqual(['', 'Kept']);
  });

  it.each([['', 20_000], ['text '.repeat(200_000), 5_000]])('stays fast on nested named elements %#', (inner, count) => {
    const ids = Array.from({ length: count }, (_, index) => `d${index}`);
    const nested = ids.map((id) => `<div id="${id}">`).join('');
    expect(names(`${nested}${inner}${'</div>'.repeat(count)}${by(...ids)}`)).toHaveLength(count);
  });
});
