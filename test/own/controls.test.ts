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

  it.each(['form-hidden', 'd-none', 'invisible', 'sr-only', 'visually', 'honeypot', 'hp-1', 'Captcha'])(
    'is unsure of a field with the class %s', (name) => {
      expect(fields(`<input class="a ${name}">`)[0]!.unsure).toBe(true);
    });

  it.each([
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
    expect(buttonsOf(parseHtml('<button class="sr-only"></button>'))[0]!.unsure).toBe(true);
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
