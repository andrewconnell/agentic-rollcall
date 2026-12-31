import { describe, expect, it } from 'vitest';
import { cell, inline, link, MESSAGE_CAP, shorten } from '../../src/render/markdown.ts';

describe('markdown escaping', () => {
  it('keeps a table cell on one row and in one column', () => {
    expect(cell('a | b\nc')).toBe('a \\| b c');
    expect(cell('a\\|b\r\n\r\n<i>&')).toBe('a\\\\\\|b &lt;i&gt;&amp;');
  });

  it('escapes HTML and joins lines outside tables', () => {
    expect(inline('a | \\ <b>\n& c')).toBe('a | \\\\ &lt;b&gt; &amp; c');
  });

  it.each([
    ['![x](https://evil.test/a.png)', '!\\[x\\](https://evil.test/a.png)'],
    ['[click](https://evil.test)', '\\[click\\](https://evil.test)'],
    // a backslash in the text must not undo the bracket's
    ['\\[click\\](https://evil.test)', '\\\\\\[click\\\\\\](https://evil.test)'],
  ])('lets %s open no link or image', (text, escaped) => {
    expect(inline(text)).toBe(escaped);
    expect(cell(text)).toBe(escaped);
  });

  it('links web addresses only', () => {
    expect(link('spec', 'https://example.com/a_(b)|c?d=|'))
      .toBe('[spec](https://example.com/a_%28b%29%7Cc?d=%7C)');
    expect(link('x', 'http://example.com')).toBe('[x](http://example.com/)');
    expect(link('<x>', 'javascript:alert(1)')).toBe('&lt;x&gt;');
    expect(link('x', 'not a URL')).toBe('x');
  });

  it('leaves no runner command in an address, and an IPv6 host as it is', () => {
    expect(link('x', 'https://example.com/##[error]a')).toBe('[x](https://example.com/##%5Berror]a)');
    expect(link('x', 'http://[::1]/')).toBe('[x](http://[::1]/)');
  });

  it('keeps the link text inside its brackets', () => {
    expect(link('a](b|\\', 'https://example.com/')).toBe('[a\\](b\\|\\\\](https://example.com/)');
  });
});

describe('shorten', () => {
  const full = 'x'.repeat(MESSAGE_CAP);

  it('leaves a text up to the cap alone, and marks where it cuts a longer one', () => {
    expect(shorten(full)).toBe(full);
    expect(shorten(`${full}y`)).toBe(`${full}…`);
  });

  it('takes a cap of its own', () => {
    expect(shorten('abcd', 4)).toBe('abcd');
    expect(shorten('abcde', 4)).toBe('abcd…');
    expect(shorten('abc🔴', 4)).toBe('abc…');
  });

  it('cuts no character in two', () => {
    expect(shorten(`${full.slice(1)}🔴`)).toBe(`${full.slice(1)}…`);
  });
});
