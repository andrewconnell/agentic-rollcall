import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('form-labels', html);

describe('form-labels', () => {
  it('skips a page with no field', async () => {
    await expect(run('<input type="hidden" name="a"><button>Go</button>')).resolves.toEqual({
      status: 'skip', message: 'the page has no form field',
    });
  });

  it('passes when every field has a label', async () => {
    await expect(run('<label>Name <input></label><input aria-label="Q">')).resolves.toEqual({
      status: 'pass', message: 'every form field has a label',
    });
  });

  it.each(['<input placeholder="Name">', '<input class="form-hidden">', '<input :aria-label="x">'])('warns on %s', async (html) => {
    await expect(run(`${html}<input title="t">`)).resolves.toEqual({
      status: 'warn',
      message: '1 field without a label that has a placeholder, may be hidden by a style sheet or is named by a script, the first of type "text" without a name',
    });
  });

  // ordinary sites that a review found to fail
  it.each([
    ['a menu without a script', '<input type="checkbox" id="t" class="nav-toggle"><label for="t"><svg></svg></label>', 'warn'],
    ['a honeypot in a hidden element', '<form><label>Name <input></label><div class="hidden"><input name="website"></div></form>', 'pass'],
    ['a swatch named by the title of its label', '<input type="radio" id="a"><label for="a" title="Red"></label>', 'pass'],
  ])('does not fail %s', async (_, html, status) => {
    await expect(run(html)).resolves.toHaveProperty('status', status);
  });

  it('counts several warned fields', async () => {
    await expect(run('<textarea placeholder="a" name="n"></textarea><input placeholder="b">')).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('2 fields without a label') as string,
    });
  });

  it('fails a field with no label and no placeholder, giving the count and the first', async () => {
    const html = '<input placeholder="p"><select name="size"></select><input placeholder=" ">';
    await expect(run(html)).resolves.toEqual({
      status: 'fail', message: '2 fields without a label, the first of type "select" with name="size"',
    });
    await expect(run('<input>')).resolves.toEqual({
      status: 'fail', message: '1 field without a label, the first of type "text" without a name',
    });
  });

  it('stays fast when the elements that name its controls are nested', async () => {
    const ids = Array.from({ length: 20_000 }, (_, index) => index);
    const html = ids.map((id) => `<div id="d${id}">`).join('') + '</div>'.repeat(ids.length)
      + ids.map((id) => `<input aria-labelledby="d${id}">`).join('');
    await expect(run(html)).resolves.toMatchObject({ status: 'fail' });
  });
});
