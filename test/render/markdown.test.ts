import { describe, expect, it } from 'vitest';
import { cell, inert, inline, link, MESSAGE_CAP, plain, shorten } from '../../src/render/markdown.ts';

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

  it('cuts no character in two', () => {
    expect(shorten(`${full.slice(1)}🔴`)).toBe(`${full.slice(1)}…`);
  });
});

describe('plain', () => {
  it('cuts first, then leaves one line of what a reader sees', () => {
    expect(plain('a\r\n\t b\u2028c\u00A0 ')).toBe('a b c');
    // controls, a bidirectional override and isolate, zero widths, half a character, a variation selector
    expect(plain('a\u0000\u001B\u202E\u2066\u200B\u200D\u00AD\uD800\uFE0Fb🔴')).toBe('ab🔴');
    expect(plain('a \u200B\n\u202E b')).toBe('a b');
    expect(plain('x'.repeat(1_000_000))).toBe(`${'x'.repeat(MESSAGE_CAP)}…`);
  });
});

describe('inert', () => {
  // what keeps a renderer from linking the text, in a place where nobody sees it
  const Z = '\u200B';

  it.each([
    ['a mention', '@octocat', `@${Z}octocat`],
    ['a mention of a team', '@org/team', `@${Z}org/team`],
    ['a mention with a character in it that nobody sees', '@\u200Doctocat', `@${Z}octocat`],
    ['an address', 'https://evil.test/x', `https:${Z}//evil.test/x`],
    ['an address in two parts', 'HTTP:\u200B//evil.test', `HTTP:${Z}//evil.test`],
    ['a www address', 'www.evil.test WWW.evil.test', `www${Z}.evil.test WWW${Z}.evil.test`],
    ['a mail address', 'mailto:a@evil.test', `mailto:a@${Z}evil.test`],
    ['a reference to an issue', '#1 a/b#2 GH-3', `#${Z}1 a/b#${Z}2 GH${Z}-3`],
    ['a link', '[x](javascript:1)', '\\[x\\](javascript:1)'],
    ['an image', '![x](http://evil.test/p.png)', `!\\[x\\](http:${Z}//evil.test/p.png)`],
    ['HTML', '<img src=x onerror=1> &lt;', '&lt;img src=x onerror=1&gt; &amp;lt;'],
    ['code spans', '`a` ``b`` ```', '\\`a\\` \\`\\`b\\`\\` \\`\\`\\`'],
    ['emphasis', '*a* **b** _c_ ~~d~~', '\\*a\\* \\*\\*b\\*\\* \\_c\\_ \\~\\~d\\~\\~'],
    ['a formula', '$x$', '\\$x\\$'],
    ['a table cell', 'a | b \\| c', 'a \\| b \\\\\\| c'],
    ['a heading on a line of its own', 'a\n# heading', `a #${Z} heading`],
    ['commands of a workflow', '::set-output name=a::b ##[error]c', `:${Z}:set-output name=a:${Z}:b #${Z}#${Z}\\[error\\]c`],
    ['an escape in front of an escape', '\\*a\\*', '\\\\\\*a\\\\\\*'],
  ])('leaves %s as text', (_name, text, escaped) => {
    expect(inert(text)).toBe(escaped);
  });

  it('leaves plain words as they are', () => {
    const text = 'Content not refreshed in 12+ months (Error, crawled: 3), "as is".';
    expect(inert(text)).toBe(text);
  });
});
