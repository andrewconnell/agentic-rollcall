import { describe, expect, it } from 'vitest';
import { cell, codeCell, codeSpan, inline, link, MESSAGE_CAP, plain, shorten } from '../../src/render/markdown.ts';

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

describe('plain', () => {
  it('cuts first, then leaves one line of what a reader sees', () => {
    expect(plain('a\r\n\t b\u2028c\u00A0 ')).toBe('a b c');
    // controls, a bidirectional override and isolate, zero widths, half a character, a variation selector
    expect(plain('a\u0000\u001B\u202E\u2066\u200B\u200D\u00AD\uD800\uFE0Fb🔴')).toBe('a b🔴');
    expect(plain('a\u202E\u200Bb')).toBe('ab');
    expect(plain('a \u200B\n\u202E b')).toBe('a b');
    expect(plain('x'.repeat(1_000_000))).toBe(`${'x'.repeat(MESSAGE_CAP)}…`);
  });
});

describe('codeSpan and codeCell', () => {
  it('puts the text between backticks, with none in it, and escapes nothing else', () => {
    expect(codeSpan(' a `b` ``` *c* <i>&\n# d | e ')).toBe('`a ʼbʼ ʼʼʼ *c* <i>& # d | e`');
    expect(codeCell('a | b || c')).toBe('`a \\| b \\|\\| c`');
  });

  it('breaks the command form that a workflow runner reads anywhere', () => {
    expect(codeSpan('a ##[error]b ###[x]')).toBe('`a ## [error]b ### [x]`');
  });

  it('lets no backslash in the text undo the escape of a pipe', () => {
    expect(codeCell('a\\|b\\\\|c\\')).toBe('`a\\ \\|b\\\\ \\|c\\`');
  });

  it.each(['', ' \n ', '\u200B\u202E'])('names a text without anything to see: %j', (text) => {
    expect([codeSpan(text), codeCell(text)]).toEqual(['(none)', '(none)']);
  });
});
