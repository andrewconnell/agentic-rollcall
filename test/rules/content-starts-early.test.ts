import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('content-starts-early', html);
const page = (body: string, head = '') => `<!doctype html><html><head><title>t</title>${head}</head><body>${body}</body></html>`;
// `before` characters of menu, then a main of `after` characters
const split = (before: number, after: number) =>
  page(`<nav>${'m'.repeat(before)}</nav><main>${'c'.repeat(after)}</main>`);
// the text is the menu, a space and the content
const found = (before: number, all: number) => `${before} of ${all} characters of text come before the content at <main>`;

describe('content-starts-early', () => {
  it('passes 1,900 characters of menu before a short article', async () => {
    const html = page(`<nav>${'m'.repeat(1_900)}</nav><article>A short post.</article>`);
    await expect(run(html)).resolves.toEqual({
      status: 'pass', message: '1900 of 1914 characters of text come before the content at <article>',
    });
  });

  it.each([
    ['passes 2,000 characters', 2_000, 100, 'pass'],
    ['warns about 2,001 characters that are over 10%', 2_001, 100, 'warn'],
    ['passes 10% of all text', 3_000, 26_999, 'pass'],
    ['warns above 10% of all text', 3_001, 26_999, 'warn'],
    ['warns about 10,000 characters that are most of the text', 10_000, 10, 'warn'],
    ['fails above 10,000 characters that are most of the text', 10_001, 10, 'fail'],
    ['warns about half of the text', 20_000, 19_999, 'warn'],
    ['fails above half of the text', 20_000, 19_998, 'fail'],
  ])('%s', async (_, before, after, status) => {
    await expect(run(split(before, after))).resolves.toEqual({
      status, message: found(before, before + 1 + after),
    });
  });

  it.each([
    ['<main>', '<main>x</main>'],
    ['role="main"', '<div role="main">x</div>'],
    ['<article>', '<article>x</article>'],
    ['<h1>', '<header><h1>x</h1></header>'],
  ])('takes %s as the start', async (_, start) => {
    const html = page(`<div>${'m'.repeat(20_000)}</div>${start}`);
    await expect(run(html)).resolves.toHaveProperty('status', 'fail');
    await expect(run(page(`${start}<div>${'m'.repeat(20_000)}</div>`))).resolves.toHaveProperty('status', 'pass');
  });

  // a paragraph is a guess at where the content starts
  it('takes a paragraph of 80 characters as the start, and then only warns', async () => {
    const menu = `<div>${'m'.repeat(20_000)}</div>`;
    const start = `<div><p>${'p'.repeat(80)}</p></div>`;
    await expect(run(page(`${menu}${start}`))).resolves.toEqual({
      status: 'warn', message: '20000 of 20081 characters of text come before the content at <p>',
    });
    await expect(run(page(`${start}${menu}`))).resolves.toHaveProperty('status', 'pass');
  });

  it('reads paragraphs of Japanese as content', async () => {
    const paragraphs = `<p>${'日'.repeat(52)}</p>`.repeat(300);
    const html = page(`<div><h2>見出し</h2>${paragraphs}</div><div class="footer"><p>${'f'.repeat(98)}</p></div>`);
    await expect(run(html)).resolves.toEqual({
      status: 'pass', message: '3 of 16002 characters of text come before the content at <p>',
    });
  });

  it.each([
    ['40 wide characters', '日'.repeat(40), 'pass'],
    ['39 wide characters and 2 others', `${'ア'.repeat(39)}ab`, 'pass'],
    ['39 wide characters and 1 other', `${'한'.repeat(39)}a`, 'skip'],
  ])('counts a paragraph of %s', async (_, text, status) => {
    await expect(run(page(`<p>${text}</p>`))).resolves.toHaveProperty('status', status);
  });

  it.each(['nav', 'header', 'footer', 'aside'])('takes no paragraph under <%s> as the start', async (tag) => {
    const html = page(`<${tag}><div><p>${'p'.repeat(80)}</p></div></${tag}>`);
    await expect(run(html)).resolves.toHaveProperty('status', 'skip');
  });

  it('skips a page where no start is found', async () => {
    await expect(run(page(`<div><p>${'p'.repeat(79)}</p><h2>x</h2></div>`))).resolves.toEqual({
      status: 'skip', message: 'no <main>, <article>, <h1> or paragraph of text to take as the start of the content',
    });
  });

  it.each(['html', 'body'])('takes a <%s role="main"> as content from the first character', async (tag) => {
    const menu = `<div>${'m'.repeat(20_000)}</div>`;
    const html = tag === 'html' ? `<html role="main"><body>${menu}</body></html>` : `<html><body role="main">${menu}</body></html>`;
    await expect(run(html)).resolves.toEqual({
      status: 'pass', message: `0 of 20000 characters of text come before the content at <${tag}>`,
    });
  });

  it('counts no style, script or SVG path before the content', async () => {
    const big = 'a'.repeat(50_000);
    const html = page(`<script type="application/json">"${big}"</script><svg><path d="${big}"/></svg><main>x</main>`,
      `<style>${big.slice(40_000)}</style>`);
    await expect(run(html)).resolves.toHaveProperty('status', 'warn');   // past 100,000 characters of HTML
    await expect(run(page(`<style>${big}</style><main>x</main>`))).resolves.toHaveProperty('status', 'pass');
  });

  // a page whose <main> starts at `position` of the HTML
  const at = (position: number) => {
    const [open, close] = ['<html><head><style>', '</style></head><body>'];
    return `${open}${'a'.repeat(position - open.length - close.length)}${close}<main>x</main></body></html>`;
  };

  it('passes a start within the first 100,000 characters of the HTML', async () => {
    await expect(run(at(99_999))).resolves.toEqual({
      status: 'pass', message: '0 of 1 characters of text come before the content at <main>',
    });
  });

  it.each([100_000, 100_001])('warns about a start %i characters into the HTML', async (position) => {
    await expect(run(at(position))).resolves.toEqual({
      status: 'warn',
      message: `0 of 1 characters of text come before the content at <main>, which starts ${position} characters into the HTML`,
    });
  });

  it('fails a late start with most of the text before it', async () => {
    const html = page(`<div>${'m'.repeat(100_000)}</div><main>x</main>`);
    await expect(run(html)).resolves.toHaveProperty('status', 'fail');
  });
});
