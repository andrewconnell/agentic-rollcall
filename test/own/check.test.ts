import { TextNode } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import { elements, homePage, isEarly, lengthOf, parseHtml, readJson, scriptText, typeOf, visibleText } from '../../src/own/check.ts';
import { context, HUGE, SITE } from '../rules/context.ts';

describe('isEarly', () => {
  it.each([[5_000, 10_000, true], [5_001, 10_000, false], [10_000, 100_000, true], [10_001, 100_000, false]])(
    '%i of %i: %s', (before, all, early) => {
      expect(isEarly(before, all)).toBe(early);
    },
  );
});

describe('visibleText', () => {
  it('gives the text without what a reader does not see', () => {
    const root = parseHtml('<html><head><style>p { color: red }</style><SCRIPT>let a = "<b>";</SCRIPT></head>'
      + '<body><p>One &amp; <b>two</b></p><template><p>later</p></template><noscript>off</noscript>'
      + '<!-- note --> three</body></html>');
    expect(visibleText(root)).toBe('One & two three');
  });

  it.each([
    ['<p>a</p><p>b</p>', 'a b'],
    ['<ul><li>a</li><li>b</li></ul><table><tr><td>c</td><td>d</td></tr></table>', 'a b c d'],
    ['<H1>a</H1>b<br>c<div></div><div>d</div>', 'a b c d'],
    ['<p>a </p>\n<p> b</p>', 'a \n b'],
    ['<p>wor<b>d</b><span>s</span></p>', 'words'],
  ])('separates blocks, and only blocks: %s', (html, text) => {
    expect(visibleText(parseHtml(html))).toBe(text);
  });

  it('gives nothing for a root that is itself unseen', () => {
    expect(visibleText(parseHtml('<script>x</script>').querySelector('script')!)).toBe('');
  });

  it('keeps the order of a tree too deep to recurse over', () => {
    const root = parseHtml(`${'<div>'.repeat(50_000)}a<i>b</i>c`);
    expect(visibleText(root)).toBe('abc');
  });
});

describe('parseHtml', () => {
  it('reads many unclosed tags without stalling', () => {
    const started = Date.now();
    expect(visibleText(parseHtml(`${'<span></p>'.repeat(50_000)}end`))).toBe('end');
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it.each([
    ['<a href=/posts/>Posts</a>', 'a', 'href', '/posts/', 'Posts'],
    ['<a title="a > b" class=x href=https://e.com/about/>About</a>', 'a', 'href', 'https://e.com/about/', 'About'],
    ['<a href=/find?q=/>Find</a>', 'a', 'href', '/find?q=/', 'Find'],
    ['<body data-x=/a/><p>Text</p></body>', 'body', 'data-x', '/a/', 'Text'],
  ])('reads a slash that ends an unquoted value as part of it: %s', (html, tag, name, value, text) => {
    const element = parseHtml(html).querySelector(tag)!;
    expect(element.getAttribute(name)).toBe(value);
    expect(visibleText(element)).toBe(text);
  });

  it('leaves text that looks like the end of such a tag as it is', () => {
    expect(visibleText(parseHtml('<p>a=/x/>b =/></p>'))).toBe('a=/x/>b =/>');
  });

  it.each(['=', '=/', '=/>', `=${'/'.repeat(100)}`])('reads 5 MB of %s without stalling', (part) => {
    const started = Date.now();
    parseHtml(part.repeat(5 * 1024 * 1024 / part.length));
    parseHtml(`=${'/'.repeat(5 * 1024 * 1024)}`);
    expect(Date.now() - started).toBeLessThan(5000);
  });

  // 0.4 s where it was written; the parser alone takes well over a minute
  it.each([
    ['side by side', `<pre>${'<span>x</span> '.repeat(133_000)}</pre>`],
    ['never closed', `<pre>${'<span></p>x '.repeat(133_000)}`],
  ])('reads 133,000 elements with text between them, %s, without stalling', (_name, html) => {
    const started = Date.now();
    const root = parseHtml(html);
    expect(elements(root)).toHaveLength(133_001);
    expect(visibleText(root)).toBe('x '.repeat(133_000));
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('reads 5 MB of comments that never end without stalling', () => {
    const started = Date.now();
    parseHtml('<!--'.repeat(5 * 1024 * 1024 / 4));
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('takes a comment that never ends for text, and one that ends for a comment', () => {
    expect(visibleText(parseHtml('<p>a<!-- b --><!-- c</p><i>d</i>'))).toBe('a<!-- c d');
    const many = visibleText(parseHtml(`<!-- x -->${'<!--<b>a</b>'.repeat(150)}`));
    expect(many.replaceAll('\f', '')).toBe('<!--a'.repeat(150));
  });

  it('gives the parser its method back, also when the parse throws', () => {
    const { remove } = TextNode.prototype;
    const root = parseHtml('<p>a</p>');
    expect(TextNode.prototype.remove).toBe(remove);
    expect(() => parseHtml(undefined as unknown as string)).toThrow(TypeError);
    expect(TextNode.prototype.remove).toBe(remove);
    root.querySelector('p')!.childNodes[0]!.remove();
    expect(visibleText(root)).toBe('');
  });

  it('parses the content of pre, and not that of script', () => {
    const root = parseHtml('<pre><b>x</b></pre><script><b>y</b></script>');
    expect(root.querySelectorAll('b')).toHaveLength(1);
  });
});

describe('homePage', () => {
  const html = (body: string) => ({ body, type: 'text/html' });

  it('gives the page after redirects, parsed', async () => {
    const { ctx } = context({ [SITE]: { to: '/home' }, '/home': html('<p>Hi</p>') });
    const { url, response, root } = await homePage(ctx);
    expect(url).toBe(`${SITE}home`);
    expect(response).toBe(await ctx.fetcher.get(SITE));
    expect(visibleText(root)).toBe('Hi');
  });

  it.each([
    ['a server error', { status: 503 }, `${SITE} answered 503`],
    ['too many requests', { status: 429 }, `${SITE} answered 429`],
    ['an error page', { status: 404, ...html('<p>Gone</p>') }, 'the home page answered 404'],
    ['a page over 5 MB', { ...HUGE, type: 'text/html' }, 'the home page is larger than 5 MB'],
    ['a text file', { body: 'Hi' }, 'the home page is not HTML'],
    ['a rejected request', new Error('reset'), 'reset'],
  ])('throws for %s', async (_name, answer, reason) => {
    await expect(homePage(context({ [SITE]: answer }).ctx)).rejects.toThrow(reason);
  });
});

describe('lengthOf', () => {
  it('counts code points, and a run of white space as one', () => {
    expect(lengthOf('  a \n b ')).toBe(3);
    expect(lengthOf('𠮷')).toBe(1);
    expect(lengthOf(' ')).toBe(0);
  });
});

describe('scriptText', () => {
  const source = (html: string): string => scriptText(parseHtml(html).querySelector('script')!);

  it('gives JSON that holds HTML as it was served', () => {
    const json = '{"a":"<a href=/x/>","b":"<a href=/y/>&amp;"}';
    const text = source(`<script type="application/ld+json">${json}</script>`);
    expect(text).toBe(json);
    expect(JSON.parse(text)).toEqual({ a: '<a href=/x/>', b: '<a href=/y/>&amp;' });
  });

  it('gives nothing for an empty script', () => {
    expect(source('<script src="/app.js"></script>')).toBe('');
  });
});

const answered = (body: string, type?: string) => ({
  url: SITE, finalUrl: SITE, status: 200, headers: new Headers(type === undefined ? {} : { 'content-type': type }),
  body, bytes: body.length, truncated: false, redirects: [],
});

describe('readJson', () => {
  it.each([
    ['{"a":1}', { value: { a: 1 } }],
    ['\uFEFF[1]', { value: [1] }],
    ['null', { value: null }],
    ['', null],
    ['<!doctype html>', null],
    ['{"a":', null],
  ])('reads %j', (body, read) => {
    expect(readJson(answered(body))).toEqual(read);
  });
});

describe('typeOf', () => {
  it.each([
    ['Application/JSON; charset=utf-8', 'application/json'],
    ['text/event-stream', 'text/event-stream'],
    [undefined, ''],
  ])('reads %j', (type, read) => {
    expect(typeOf({ ...answered(''), headers: new Headers(type === undefined ? {} : { 'content-type': type }) }))
      .toBe(read);
  });
});

describe('homePage, asked by several checks', () => {
  it('is parsed once', async () => {
    const { ctx } = context({ '/': { body: '<html><p>a</p>', type: 'text/html' } });
    const [first, second] = await Promise.all([homePage(ctx), homePage(ctx)]);
    expect(second.root).toBe(first.root);
  });
});
