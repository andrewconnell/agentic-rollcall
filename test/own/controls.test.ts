import { describe, expect, it } from 'vitest';
import { parseHtml } from '../../src/own/check.ts';
import { buttonsOf, fieldsOf, toolForms, wordsIn } from '../../src/own/controls.ts';

const fields = (html: string) => fieldsOf(parseHtml(html));
const labels = (html: string) => fields(html).map((field) => field.label);
const names = (html: string) => buttonsOf(parseHtml(html)).map((button) => button.name);

describe('fieldsOf', () => {
  it('finds the inputs a person fills, the selects and the textareas, with their types', () => {
    const html = ['hidden', 'submit', 'button', 'reset', 'image', 'EMAIL', ''].map((type) => `<input type="${type}">`)
      .join('') + '<input name="n"><select></select><textarea></textarea>';
    expect(fields(html).map((field) => field.type)).toEqual(['email', 'text', 'text', 'select', 'textarea']);
    expect(fields(html)[2]).toMatchObject({ name: 'n', placeholder: '', label: '', unsure: false });
  });

  it.each(['<input disabled>', '<input tabindex="-1">', '<input hidden>', '<div aria-hidden="true"><input></div>',
    '<dialog><input></dialog>', '<div style="color:red; display : none"><input></div>',
    '<input style="visibility:hidden">', '<div inert><input></div>', '<fieldset disabled><input></fieldset>', '<template><input></template>',
    '<noscript><input></noscript>'])('leaves out %s', (html) => {
    expect(fields(html)).toEqual([]);
  });

  it('keeps a field of an open dialog and an enabled fieldset', () => {
    expect(fields('<dialog open><fieldset><input></fieldset></dialog>')).toHaveLength(1);
  });

  it.each(['form-hidden', 'overflow-hidden', 'visually', 'ahp-b', 'Captcha', 'hidden md:block', 'd-none d-md-flex'])(
    'is unsure of a field with the class %s', (name) => {
      expect(fields(`<input class="a ${name}">`)[0]!.unsure).toBe(true);
    });

  it.each(['hidden', 'is-hidden', 'hide', 'sr-only', 'visually-hidden', 'visuallyhidden', 'd-none', 'invisible', 'honeypot', 'my-honeypot',
    'honeypot_field', 'hp', 'hp-field', 'screen-reader-text'])('leaves out a field that the class %s hides, on it or around it', (name) => {
    expect(fields(`<input class="a ${name}">`)).toEqual([]);
    expect(fields(`<form><div class="${name}"><p><input></p></div></form>`)).toEqual([]);
    expect(names(`<div class="${name}"><span><button></button></span></div>`)).toEqual([]);
  });

  it('is unsure of a field in a form that a class hides, or that is in what it hides', () => {
    for (const html of ['<form class="hidden"><p><input></p></form>', '<div class="modal hidden"><form><p><input></p></form></div>',
      '<div class="hidden md:block"><input></div>']) {
      expect(fields(html), html).toMatchObject([{ unsure: true }]);
    }
    expect(fields('<div class="overflow-hidden hero"><input></div>')).toMatchObject([{ unsure: false }]);
    expect(fields('<div class="hidden"></div><input>')).toMatchObject([{ unsure: false }]);
  });

  it('is quick about a deep page of hidden elements', () => {
    expect(fields(`<form>${'<div class="hidden">'.repeat(50_000)}${'<input>'.repeat(50_000)}`)).toEqual([]);
  });

  it('is unsure of a checkbox or a radio button whose label has only an icon', () => {
    for (const type of ['checkbox', 'radio']) {
      expect(fields(`<input type="${type}" id="t"><label for="t"><svg></svg></label>`)).toMatchObject([{ label: '', unsure: true }]);
    }
    expect(fields('<input id="t"><label for="t"><svg></svg></label><input type="checkbox">')).toMatchObject([{ unsure: false }, { unsure: false }]);
  });

  it.each([
    ['<input :aria-label="x">', true], ['<input v-bind:title="x">', true], ['<input [attr.aria-label]="x">', true],
    ['<label for="f" x-text="x"></label><input id="f">', true], ['<label><b v-text="x"></b><input></label>', true],
    ['<input :value="x" data-bind="value: x">', false], ['<label><input :title="x">Shown</label>', false], ['<label for="f"></label><input id="f">', false],
  ])('knows whether a script names %s', (html, scripted) => {
    expect(fields(html)).toMatchObject([{ scripted }]);
  });

  it.each([
    ['<label for="f" title="Red"></label><input id="f">', 'Red'],
    ['<label title="Size"><select></select></label>', 'Size'],
    ['<label for="f" title="no">Text</label><input id="f">', 'Text'],
    ['<p id="a">By id</p><input aria-labelledby="a" aria-label="no">', 'By id'],
    ['<input aria-label=" Label " title="no">', 'Label'],
    ['<label for="f">For</label><input id="f" title="no">', 'For'],
    ['<input id="f"><label for="f">After</label>', 'After'],
    ['<label>Wrap <select><option>Red</option></select></label>', 'Wrap'],
    ['<label>Note <textarea>typed</textarea><button>Help</button></label>', 'Note'],
    ['<label><span><label>Out<input></label></span></label>', 'Out'],
    // a label names one control: its first, or the one that `for` points at
    ['<label>First<input><input><select></select></label>', 'First,,'],
    ['<label><input type="hidden">Shown<input></label>', 'Shown'],
    ['<label><meter></meter>Taken<input></label>', ''],
    ['<label for="other">Else<input></label><input id="other">', ',Else'],
    ['<label for="">None<input></label>', ''],
    ['<label>Outer <span><input></span></label>', 'Outer'],
    ['<label for="f"></label><input id="f" title=" Title ">', 'Title'],
    ['<label for="f"><svg></svg></label><input id="f">', ''],
    ['<label for="f"><svg><title>Search</title></svg></label><input id="f">', 'Search'],
    ['<label for="f"><img alt="Query"></label><input id="f">', 'Query'],
    ['<label for="f" hidden>Kept</label><input id="f">', 'Kept'],
    // labels left open hold the next ones, which still name their fields
    ['<label for="a">A<input id="a"><label for="b">B<input id="b">', 'A,B'],
    ['<label for="">None</label><input id=""><input placeholder="p">', ','],
  ])('labels %s', (html, expected) => {
    expect(labels(html).join()).toBe(expected);
  });

  it.each(['<label>', '<label for="f">'])('stays fast on 100,000 nested %s', (label) => {
    expect(fields(`${label.repeat(100_000)}<input id="f">`)).toHaveLength(1);
  });

  it('stays fast when many fields share one large label without text', () => {
    const start = performance.now();
    expect(fields(`<label for="a">${'<i></i>'.repeat(20_000)}</label>${'<input id="a">'.repeat(20_000)}`)).toHaveLength(20_000);
    expect(performance.now() - start).toBeLessThan(5_000);
  });

  it('hides nothing for a class of the page, or one that only starts like that of a honeypot', () => {
    expect(fields('<html class="hidden"><body class="hidden"><div class="hp-hero"><input></div></body></html>')).toMatchObject([{ unsure: false }]);
  });

  it('stays fast when many fields share one large label', () => {
    expect(fields(`<label>${'<input>'.repeat(20_000)}</label>`)).toHaveLength(20_000);
  });
});

describe('buttonsOf', () => {
  it.each([
    ['<button>Go</button>', 'Go'],
    ['<p id="a">By id</p><button aria-labelledby="a">no</button>', 'By id'],
    ['<button aria-label="Close">x</button>', 'Close'],
    ['<button><img alt="Cart"></button>', 'Cart'],
    ['<button><svg><title>Menu</title></svg></button>', 'Menu'],
    ['<button><span aria-hidden="true">x</span></button>', ''],
    ['<button><span style="display:none">x</span></button>', ''],
    ['<button title="T"><svg></svg></button>', 'T'],
    ['<label for="b">Named</label><button id="b"></button>', 'Named'],
    ['<label>Around <button></button></label>', 'Around'],
    ['<div role="button">Div</div>', 'Div'],
    ['<input type="submit">', 'Submit'],
    ['<input type="reset">', 'Reset'],
    ['<input type="submit" value="">', ''],
    ['<input type="button" value="V">', 'V'],
    ['<input type="button">', ''],
    ['<input type="image" alt="Buy">', 'Buy'],
    ['<input type="image" title="T">', 'T'],
    ['<input type="image">', ''],
    ['<input type="checkbox" role="button" aria-label="On">', 'On'],
  ])('names %s', (html, expected) => {
    expect(names(html)).toEqual([expected]);
  });

  it('gives a label to no element that cannot have one', () => {
    expect(names('<label>Wrap <div role="button"></div></label>')).toEqual(['']);
    expect(names('<label for="d">For</label><div id="d" role="button"></div>')).toEqual(['']);
    expect(names('<label>Wrap <div role="button"></div><button></button></label>')).toEqual(['', 'Wrap']);
  });

  it('leaves out what no one sees or can use', () => {
    expect(names('<button disabled></button><button tabindex="-1"></button><button hidden></button>'
      + '<dialog><button></button></dialog><a href="/">link</a><input type="text">')).toEqual([]);
  });

  it('reads a button that holds another for its own text', () => {
    expect(names('<button>A<button>B</button></button>')).toEqual(['A', 'B']);
    expect(names('<div role="button"><button>x</button> Delete</div>')).toEqual(['Delete', 'x']);
    expect(names('<button><span role="button">In</span></button>')).toEqual(['In', 'In']);
  });

  it.each(['<button>', '<div role="button">'])('stays fast on 50,000 nested %s', (open) => {
    expect(names(open.repeat(50_000))).toHaveLength(50_000);
  });

  it('is unsure of one that a style sheet may hide', () => {
    expect(buttonsOf(parseHtml('<button class="menu-hidden"></button>'))[0]!.unsure).toBe(true);
  });

  it.each([
    [':aria-label="x"', true], ['x-bind:aria-label="x"', true], ['v-bind:aria-label="x"', true], ['x-text="x"', true], ['v-text="x"', true],
    ['[attr.aria-label]="x"', true], ['data-bind="text: x"', true], ['data-i18n="x"', true], ['[innerText]="x"', true],
    ['@click="x" :class="y" x-show="z"', false],
  ])('knows whether a script names one with %s', (attributes, scripted) => {
    const one = (html: string) => buttonsOf(parseHtml(html));
    expect(one(`<button ${attributes}><svg></svg></button>`)).toMatchObject([{ name: '', scripted }]);
    expect(one(`<button><i></i><span ${attributes}></span></button>`)).toMatchObject([{ name: '', scripted }]);
    expect(one(`<button ${attributes}>Go</button>`)).toMatchObject([{ name: 'Go', scripted: false }]);
  });

  it('takes no script of a button for that of the one around it', () => {
    expect(buttonsOf(parseHtml('<button><button x-text="a"></button></button>'))).toMatchObject([{ scripted: false }, { scripted: true }]);
  });
});

describe('toolForms', () => {
  it('reads a tool form with its fields and submit buttons', () => {
    const [form, ...rest] = toolForms(parseHtml('<form id="f" toolname=" find " tooldescription=" Finds ">'
      + '<input name="q"><input name="other" form="x"><button>Search</button><button type="button">No</button>'
      + '<input type="submit" value="Send"><input type="image" alt="Img"><button type="reset">R</button>'
      + '<div role="button">D</div></form><input name="out" form="f"><button form="f">Outside</button>'));
    expect(rest).toEqual([]);
    expect(form).toMatchObject({ tool: 'find', description: 'Finds', submits: ['Search', 'Send', 'Img', 'Outside'] });
    expect(form!.fields.map((field) => field.name)).toEqual(['q', 'out']);
  });

  it('leaves out a control that a class hides', () => {
    expect(toolForms(parseHtml('<form toolname="a"><div class="honeypot"><input name="website"><button>x</button></div><input name="q"></form>')))
      .toMatchObject([{ fields: [{ name: 'q' }], submits: [] }]);
  });

  it.each(['toolname="a"', 'tooldescription="a"', 'toolautosubmit'])('takes a form with %s', (attribute) => {
    expect(toolForms(parseHtml(`<form ${attribute}></form>`))).toHaveLength(1);
  });

  it('takes no other form, and none that is not shown or is inside one', () => {
    expect(toolForms(parseHtml('<form></form><form hidden toolname="a"></form><form><form toolname="b">'))).toEqual([]);
  });
});

describe('wordsIn', () => {
  it('splits at signs, digits and letter case', () => {
    expect(wordsIn('billingAddress1[zip_code].URLName-é')).toEqual(
      ['billing', 'address', 'zip', 'code', 'url', 'name', 'é']);
  });
});
