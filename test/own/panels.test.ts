import { describe, expect, it } from 'vitest';
import { parseHtml, visibleText } from '../../src/own/check.ts';
import { panelGroups } from '../../src/own/panels.ts';

const read = (html: string) => panelGroups(parseHtml(html))
  .map(({ kind, panels }) => ({
    kind, panels: panels.map(({ label, element }) => [label, visibleText(element).replace(/\s+/g, ' ').trim()]),
  }));

const tabs = (...panels: string[][]) => ({ kind: 'tabs', panels });

describe('panelGroups', () => {
  it('reads the tabs of Docusaurus, whose hidden panels stand beside a tab list', () => {
    expect(read(`<div class="tabs-container"><ul role="tablist"><li role="tab">npm</li><li role="tab">yarn</li></ul>
      <div><div role="tabpanel">a</div><div role="tabpanel" hidden>b</div></div></div>`))
      .toEqual([tabs(['npm', 'a'], ['yarn', 'b'])]);
  });

  it('groups panels that the tabs of one list control, as on Mintlify, whatever holds them', () => {
    expect(read(`<div role="tablist"><button role="tab" aria-controls="p1">macOS</button>
      <button role="tab" aria-controls="p2 x">Linux</button></div>
      <div><div role="tabpanel" id="p2">b</div></div><div><div role="tabpanel" id="p1">a</div></div>`))
      .toEqual([tabs(['Linux', 'b'], ['macOS', 'a'])]);
  });

  it('groups panels that name the tabs of one list', () => {
    expect(read(`<div role="tablist"><a role="tab" id="t1">C#</a><a role="tab" id="t2">Go</a></div>
      <section><div role="tabpanel" aria-labelledby="t1">a</div></section>
      <section><div role="tabpanel" aria-labelledby="t2">b</div></section>`))
      .toEqual([tabs(['C#', 'a'], ['Go', 'b'])]);
  });

  it('takes a named tab that stands in no list for its label alone', () => {
    expect(read('<b role="tab" id="t1">A</b><div><p role="tabpanel" aria-labelledby="t1">a</p></div>'))
      .toEqual([tabs(['A', 'a'])]);
  });

  it('gives no label when a tab list has another number of tabs', () => {
    expect(read('<div role="tablist"><i role="tab">A</i></div><div><p role="tabpanel">a</p><p role="tabpanel">b</p></div>'))
      .toEqual([tabs(['', 'a'], ['', 'b'])]);
  });

  it('reads the tabs of MkDocs Material', () => {
    expect(read(`<div class="tabbed-set"><input><input>
      <div class="tabbed-labels"><label>Python</label><label>Rust</label></div>
      <div class="tabbed-content"><div class="tabbed-block">a</div><div class="tabbed-block">b</div></div></div>`))
      .toEqual([tabs(['Python', 'a'], ['Rust', 'b'])]);
  });

  it('gives the labels of a row that has more of them than there are panels, and reads panels at the top', () => {
    expect(read('<div><div class="tabbed-labels"><label>A</label><label>B</label></div><div><p class="tabbed-block">a</p></div></div>'))
      .toEqual([tabs(['A', 'a'])]);
    expect(read('<p class="tabbed-block">a</p>')).toEqual([tabs(['', 'a'])]);
  });

  it('ends the label of a tab where the next one starts within it', () => {
    expect(read(`<b role="tab" aria-controls="p1">A <i>1</i><b role="tab" aria-controls="p2">B</b></b>
      <div><p role="tabpanel" id="p1">a</p><p role="tabpanel" id="p2">b</p></div>`))
      .toEqual([tabs(['A 1', 'a'], ['B', 'b'])]);
  });

  it('reads the tabs of sphinx-design', () => {
    expect(read(`<div class="sd-tab-set"><input><label class="sd-tab-label">A</label><div class="sd-tab-content">a</div>
      <input><label class="sd-tab-label">B</label><div class="sd-tab-content">b</div></div>`))
      .toEqual([tabs(['A', 'a'], ['B', 'b'])]);
  });

  it('gives a tabbed block without labels an empty label', () => {
    expect(read('<div><div class="tabbed-block">a</div></div><div><div class="sd-tab-content">b</div></div>'))
      .toEqual([tabs(['', 'a']), tabs(['', 'b'])]);
  });

  it('takes two or more details with one parent for an accordion', () => {
    expect(read('<div><details><summary>Q1</summary>a</details><details>b</details></div><div><details>c</details></div>'))
      .toEqual([{ kind: 'accordion', panels: [['Q1', 'Q1 a'], ['', 'b']] }]);
  });

  it('gives groups in document order, and one hidden panel is a group', () => {
    expect(read(`<div><div role="tabpanel" aria-hidden="true">a</div></div>
      <div><details>b</details><details>c</details></div><div><div role="tabpanel">d</div></div>`)
      .map((group) => group.kind)).toEqual(['tabs', 'accordion', 'tabs']);
  });

  it('gives no group inside a panel', () => {
    expect(read(`<div><div role="tabpanel"><div><div role="tabpanel">a</div></div>
      <details>b</details><details>c</details></div></div>`)).toHaveLength(1);
  });

  it('finds tabs inside one details', () => {
    expect(read('<details><div><div role="tabpanel">a</div></div></details>')).toEqual([tabs(['', 'a'])]);
  });

  it.each(['nav', 'header', 'footer', 'aside', 'template', 'noscript'])('leaves out menus in <%s>', (tag) => {
    expect(read(`<${tag}><div><details>a</details><details>b</details><p role="tabpanel">c</p></div></${tag}>`)).toEqual([]);
  });

  it.each(['<div hidden>', '<div style="display: none">', '<dialog>'])('leaves out what %s holds', (open) => {
    expect(read(`${open}<details>a</details><details>b</details></${open.slice(1).split(/[ >]/)[0]}>`)).toEqual([]);
  });

  it('gives no group for the slides of a carousel', () => {
    expect(read('<div><div role="tabpanel" aria-roledescription="slide"><details>a</details><details>b</details></div></div>'))
      .toEqual([]);
  });

  it('finds nothing on a page without tabs', () => {
    expect(read('<main><h1>a</h1><ul><li>b</li></ul></main>')).toEqual([]);
  });

  it.each([
    ['panels beside a list', `<div role="tablist">${'<i role="tab">a</i>'.repeat(50_000)}</div><div>${'<p role="tabpanel">b</p>'.repeat(50_000)}</div>`],
    ['panels of one large tab', `<div role="tablist"><i role="tab" id="t">${'a '.repeat(50_000)}</i></div>${'<p role="tabpanel" aria-labelledby="t">b</p>'.repeat(50_000)}`],
    ['tabbed blocks', `<div class="tabbed-labels">${'<label>a</label>'.repeat(50_000)}</div><div>${'<p class="tabbed-block">b</p>'.repeat(50_000)}</div>`],
    ['sphinx tabs', `<div>${'<label>a</label><p class="sd-tab-content">b</p>'.repeat(50_000)}</div>`],
    ['tabbed blocks of one parent each', '<div><p class="tabbed-block">x</p></div>'.repeat(50_000)],
    ['tabbed blocks of one parent each beside one row', `<div class="tabbed-labels">${'<label>a</label>'.repeat(50_000)}</div>${'<div><p class="tabbed-block">x</p></div>'.repeat(50_000)}`],
    ['sphinx tabs of a list each', `${Array.from({ length: 50_000 }, (_, n) => `<div role="tablist"><i role="tab" id="t${n}">a</i></div>`).join('')}<div>${Array.from({ length: 50_000 }, (_, n) => `<p class="sd-tab-content" aria-labelledby="t${n}">x</p>`).join('')}</div>`],
    ['panels of a parent each that name one large tab', `<i role="tab" id="t">${'a '.repeat(50_000)}</i>${'<div><p role="tabpanel" aria-labelledby="t">x</p></div>'.repeat(50_000)}`],
    ['nested tabs that name a panel each', `${Array.from({ length: 50_000 }, (_, n) => `<b role="tab" aria-controls="p${n}">a`).join('')}${'</b>'.repeat(50_000)}<div>${Array.from({ length: 50_000 }, (_, n) => `<p role="tabpanel" id="p${n}">x</p>`).join('')}</div>`],
    ['nested tab lists', '<div role="tablist"><b role="tab">a</b>'.repeat(50_000)],
  ])('reads 50,000 %s in under 5 seconds', (_, html) => {
    const root = parseHtml(html);
    const start = Date.now();
    panelGroups(root);
    expect(Date.now() - start).toBeLessThan(5000);
  });
});
