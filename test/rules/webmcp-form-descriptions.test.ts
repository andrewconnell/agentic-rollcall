import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('webmcp-form-descriptions', html);
const form = (inner: string, attributes = 'toolname="search_orders" tooldescription="Finds orders"') =>
  `<form ${attributes}>${inner}</form>`;

describe('webmcp-form-descriptions', () => {
  it('skips a page with no tool form', async () => {
    await expect(run('<form><input></form>')).resolves.toEqual({
      status: 'skip', message: 'the page as served has no form with WebMCP attributes',
    });
  });

  it.each([
    '', '<input name="q" toolparamdescription="Words">', '<label>Words <input name="q"></label>',
    '<input name="q" aria-description="Words">', '<input>',
    '<label><input type="radio" name="s">Small</label><input type="radio" name="s">',
  ])('passes a described form with %s', async (inner) => {
    await expect(run(form(inner))).resolves.toEqual({
      status: 'pass', message: 'every WebMCP form is named and described, with its parameters',
    });
  });

  it('names a form without a toolname, and says "it is not" of one parameter', async () => {
    await expect(run(form('', 'toolautosubmit'))).resolves.toEqual({
      status: 'fail', message: 'a form lacks toolname or tooldescription, so it is offered as no tool',
    });
    await expect(run(form('<input name="q">'))).resolves.toEqual({
      status: 'fail', message: 'the form "search_orders" has 1 parameter and it is not described',
    });
  });

  it.each(['tooldescription="d"', 'toolname="a"', 'toolname=" " tooldescription="d"',
    'toolname="a" tooldescription=""'])('fails a form with only %s', async (attributes) => {
    await expect(run(form('', attributes))).resolves.toMatchObject({
      status: 'fail', message: expect.stringContaining('lacks toolname or tooldescription') as string,
    });
  });

  it('fails a form with no described parameter', async () => {
    await expect(run(form('<input name="q"><input name="p" toolparamdescription=" ">'))).resolves.toEqual({
      status: 'fail', message: 'the form "search_orders" has 2 parameters and none is described',
    });
  });

  it('warns when some parameters are not described', async () => {
    await expect(run(form('<input name="q" title="Words"><input name="page">'))).resolves.toEqual({
      status: 'warn', message: 'the form "search_orders" does not describe 1 of 2 parameters, the first "page"',
    });
  });

  it.each(['find orders', 'a'.repeat(129), 'Form1', 'tool', 'submit', 'action', 'test', 'myTool', 'untitled2'])(
    'warns on the name %s', async (name) => {
      await expect(run(form('', `toolname="${name}" tooldescription="d"`))).resolves.toMatchObject({
        status: 'warn', message: expect.stringContaining('toolname') as string,
      });
    });

  it('fails when any form fails, after one that warns', async () => {
    await expect(run(form('', 'toolname="form" tooldescription="d"') + form('', 'toolname="ok"'))).resolves
      .toMatchObject({ status: 'fail' });
  });
});
