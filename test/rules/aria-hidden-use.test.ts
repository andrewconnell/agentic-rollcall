import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('aria-hidden-use', html);
const passed = { status: 'pass', message: 'no element that can take focus is under aria-hidden="true"' };
const warned = (count: number, first: string) => ({
  status: 'warn',
  message: count === 1
    ? `1 element that can take focus is, or is under, aria-hidden="true": ${first}`
    : `${count} elements that can take focus are, or are under, aria-hidden="true", the first ${first}`,
});
const under = (html: string) => `<div aria-hidden="true">${html}</div>`;

describe('aria-hidden-use', () => {
  it.each(['body', 'html'])('fails aria-hidden on <%s>', async (tag) => {
    await expect(run(`<${tag} aria-hidden="TRUE"><p>x</p></${tag}>`)).resolves.toEqual({
      status: 'fail', message: `<${tag}> has aria-hidden="true", which hides the whole page`,
    });
  });

  it.each([
    ['<a href="/x">x</a>', '<a href="/x">'], ['<map><area href="/x"></map>', '<area href="/x">'],
    ['<button id="b">x</button>', '<button id="b">'], ['<select name="s"></select>', '<select name="s">'],
    ['<textarea></textarea>', '<textarea>'], ['<input>', '<input>'], ['<details><summary>x</summary></details>', '<summary>'],
    ['<iframe></iframe>', '<iframe>'], ['<audio controls></audio>', '<audio>'], ['<video controls></video>', '<video>'],
    ['<div contenteditable></div>', '<div>'], ['<div contenteditable="true"></div>', '<div>'],
    ['<span tabindex="0">x</span>', '<span>'], ['<span tabindex="3">x</span>', '<span>'],
    ['<fieldset disabled><a href="/x">x</a></fieldset>', '<a href="/x">'],
    ['<a href="/x" tabindex="none">x</a>', '<a href="/x">'],
    ['<dialog open><button>x</button></dialog>', '<button>'],
  ])('warns about %s', async (html, first) => {
    await expect(run(under(html))).resolves.toEqual(warned(1, first));
  });

  it.each(['role="dialog"', 'role="AlertDialog"', 'aria-modal="true"'])('leaves out a closed dialog, %s', async (mark) => {
    await expect(run(`<div aria-hidden="true" ${mark}><button>Close</button></div>`)).resolves.toEqual(passed);
    await expect(run(`<div ${mark}><p aria-hidden="true"><button>Close</button></p></div>`))
      .resolves.toEqual(warned(1, '<button>'));
  });

  it('warns about a control with aria-hidden itself', async () => {
    await expect(run('<button aria-hidden="true">x</button>')).resolves.toEqual(warned(1, '<button>'));
  });

  it('counts the controls and names the first', async () => {
    await expect(run(under('<div><a href="/a">a</a></div><button>b</button>')))
      .resolves.toEqual(warned(2, '<a href="/a">'));
  });

  it.each([
    '<a name="top">x</a>', '<area>', '<button disabled>x</button>', '<input disabled tabindex="0">',
    '<input type="HIDDEN">', '<fieldset disabled><div><input></div></fieldset>', '<audio></audio>', '<video></video>',
    '<div contenteditable="false"></div>', '<span>x</span>', '<a href="/x" tabindex="-1">x</a>',
    '<span tabindex="-1">x</span>', '<div hidden><a href="/x">x</a></div>', '<div inert><a href="/x">x</a></div>',
    '<a href="/x" hidden>x</a>', '<div style="color: red; DISPLAY : none !important"><a href="/x">x</a></div>',
    '<a href="/x" style="visibility:hidden;">x</a>', '<template><a href="/x">x</a></template>',
    '<noscript><a href="/x">x</a></noscript>', '<dialog><button>x</button></dialog>',
  ])('passes %s, which cannot take focus', async (html) => {
    await expect(run(under(html))).resolves.toEqual(passed);
  });

  it.each([
    '<a href="/x"><svg aria-hidden="true"></svg> Docs</a>', '<button><i aria-hidden="true">★</i> Save</button>',
    '<div aria-hidden="false"><a href="/x">x</a></div>', '<div aria-hidden><a href="/x">x</a></div>',
    '<div aria-hidden="true"></div><a href="/x">x</a>',
  ])('passes %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });
});
