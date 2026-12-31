import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('button-names', html);

describe('button-names', () => {
  it('skips a page with no button', async () => {
    await expect(run('<a href="/">a</a><button hidden></button>')).resolves.toEqual({
      status: 'skip', message: 'the page has no button',
    });
  });

  it('does not judge a button of an inert part of the page', async () => {
    await expect(run('<div inert><button></button></div>')).resolves.toMatchObject({ status: 'skip' });
  });

  it('passes when every button has a name', async () => {
    await expect(run('<button>Go</button><input type="submit">')).resolves.toEqual({
      status: 'pass', message: 'every button has a name',
    });
  });

  it('warns when only buttons that a style sheet may hide have none', async () => {
    await expect(run('<button class="menu-hidden" id="x"></button>')).resolves.toEqual({
      status: 'warn',
      message: '1 button without a name that a style sheet may hide, the first with id="x"',
    });
  });

  it('warns when a script sets the name', async () => {
    await expect(run(`<button :aria-label="dark ? 'Light' : 'Dark'" id="x"><svg></svg></button><button class="menu-hidden"></button>`)).resolves.toEqual({
      status: 'warn', message: '1 button whose name is set by a script and could not be read, the first with id="x"',
    });
  });

  it('fails a button without a name, giving the count and the first', async () => {
    await expect(run('<button class="sr-only"></button><button class="nav toggle"></button><button></button>'))
      .resolves.toEqual({
        status: 'fail', message: '2 buttons without a name, the first with class="nav toggle"',
      });
    await expect(run('<button></button>')).resolves.toEqual({
      status: 'fail', message: '1 button without a name, the first with no id or class',
    });
  });

  it('stays fast when the elements that name its controls are nested', async () => {
    const ids = Array.from({ length: 20_000 }, (_, index) => index);
    const html = ids.map((id) => `<div id="d${id}">`).join('') + '</div>'.repeat(ids.length)
      + ids.map((id) => `<button aria-labelledby="d${id}"></button>`).join('');
    await expect(run(html)).resolves.toMatchObject({ status: 'fail' });
  });
});
