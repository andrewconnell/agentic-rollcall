import { parse, TextNode, type HTMLElement, type Node } from 'node-html-parser';
import { describe, expect, it } from 'vitest';
import {
  elements, homePage, isEarly, isHidden, lengthOf, parseHtml, perRun, readJson, readJsonObject, reasonOf, scriptText, typeOf,
  visibleText,
} from '../../src/own/check.ts';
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

  it('marks where an element starts and ends, without a gap in a word', () => {
    const around = (element: HTMLElement): [string, string] | undefined =>
      (element.rawTagName === 'a' ? ['[', ']'] : undefined);
    expect(visibleText(parseHtml('<p>a <a>b<i>c</i></a>d</p><a>e</a><a><p>f</p></a>g'), { around })).toBe('a [bc]d [e][ f ]g');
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
  body, bytes: body.length, truncated: false, redirects: [], waited: 0,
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

// The trees of sloppy pages: what a tag holds decides verdicts.
type Tree = string | [tag: string, attributes: Record<string, string>, ...children: Tree[]];
const treeOf = (node: Node): Tree => (node instanceof TextNode
  ? node.rawText
  : [(node as HTMLElement).rawTagName ?? '', (node as HTMLElement).attributes, ...node.childNodes.map(treeOf)]);

const SLOPPY = [
  '<p><b><i>one</b> two</i></p>',
  '<p>one<p>two</p></p>',
  '<b><p>one</b>two</p>',
  '<table><td>one<td>two<tr><th>three</table>',
  '<tr><td>one</td></tr>',
  '<div><table><p>one</p></table></div>',
  '<a href="/a">one<a href="/b">two</a> three</a>',
  '<ul><li>one<li>two<ul><li>three</ul></ul>',
  '<ol><li><p>one<li><p>two</ol>',
  '<html>loose <body>text</body></html>',
  'no element at all',
  '&amp; &lt;p&gt; &#x41; &unknown; & alone',
  '<p><![CDATA[<b>one</b>]]></p>',
  '<script>let a = "<p>one</p>"; // <!--</script><p>two</p>',
  '<style>p::after { content: "<b>" }</style><noscript><p>off</noscript>',
  '<pre><span>one</span>\n  <span>two</pre> three',
  '<div><span>one</div>two</span>',
  '</p>one</div><br/><br></br><hr>',
  '<h1>one<h2>two</h1>three',
  '<select><option>one<option>two</select><dl><dt>a<dd>b<dt>c</dl>',
  '<div a=1 a=2 b=\'x y\' c><!-- note --><img src=x.png>',
];

describe('the trees that parseHtml builds', () => {
  // the patch of `TextNode.prototype.remove` rests on a parse only ever adding
  it.each(SLOPPY)('are those of the parser itself: %s', (html) => {
    const own = parse(html, { parseNoneClosedTags: true, blockTextElements: { script: true, style: true, noscript: true } });
    expect(treeOf(parseHtml(html))).toEqual(treeOf(own));
  });

  // written out, so that a parser that builds other trees fails here
  it.each<[string, Tree]>([
    ['<p><b><i>one</b> two</i></p>', ['', {}, ['p', {}, ['b', {}, ['i', {}, 'one', ' two']]]]],
    ['<table><td>one<td>two<tr><th>three</table>',
      ['', {}, ['table', {}, ['td', {}, 'one'], ['td', {}, 'two', ['tr', {}, ['th', {}, 'three']]]]]],
    ['<a href="/a">one<a href="/b">two</a> three</a>',
      ['', {}, ['a', { href: '/a' }, 'one', ['a', { href: '/b' }, 'two'], ' three']]],
    ['<div><span>one</div>two</span>', ['', {}, ['div', {}, ['span', {}, 'one', 'two']]]],
  ])('stay as they are: %s', (html, tree) => {
    expect(treeOf(parseHtml(html))).toEqual(tree);
  });
});

describe('the parser after a parse', () => {
  it('has its own method of text nodes no more than before', () => {
    // the parser gives text nodes none of their own: it is inherited
    expect(Object.hasOwn(TextNode.prototype, 'remove')).toBe(false);
    parseHtml('<p>one</p>');
    expect(Object.hasOwn(TextNode.prototype, 'remove')).toBe(false);
  });

  it('gets back a method that text nodes have of their own', () => {
    const own = function remove(this: TextNode) { return this; };
    TextNode.prototype.remove = own;
    try {
      parseHtml('<p>one</p>');
      expect(TextNode.prototype.remove).toBe(own);
    } finally {
      Reflect.deleteProperty(TextNode.prototype, 'remove');
    }
  });
});

describe('readJsonObject', () => {
  it('gives the object, whatever its type, and asks for the media type named', async () => {
    const { ctx } = context({ '/a.json': (_, headers) => ({ body: `{"accept":"${headers.get('accept')}"}` }) });
    expect(await readJsonObject(ctx, `${SITE}a.json`, 'application/x+json')).toMatchObject({
      url: `${SITE}a.json`, response: { status: 200 }, value: { accept: 'application/x+json' },
    });
    expect(await readJsonObject(ctx, '/a.json')).toMatchObject({ value: { accept: 'null' } });
  });

  it.each([
    [{ status: 404, body: '{}' }, 'answered 404'],
    [{ body: '<!doctype html><p>Home' }, 'is HTML, not JSON'],
    [{ body: 'hello' }, 'is not JSON'],
    [{ body: '[1]' }, 'is not a JSON object'],
  ])('says why %j is none', async (answer, none) => {
    expect(await readJsonObject(context({ '/a.json': answer }).ctx, '/a.json')).toEqual({ none });
  });

  it.each([
    [{ status: 503 }, 'https://a.test/a.json answered 503'],
    [HUGE, 'https://a.test/a.json is larger than 5 MB'],
  ])('throws where there is no answer to judge', async (answer, reason) => {
    await expect(readJsonObject(context({ '/a.json': answer }).ctx, '/a.json')).rejects.toThrow(reason);
  });
});

describe('perRun', () => {
  it('works once for each run and key', async () => {
    const seen: string[] = [];
    const survey = perRun(async (ctx, key) => { seen.push(`${ctx.site} ${key}`); return { key }; });
    const [one, two] = [context({}).ctx, context({}).ctx];
    expect(await survey(one)).toBe(await survey(one));
    expect(await survey(one, 'b')).toEqual({ key: 'b' });
    expect(seen).toEqual([`${SITE} `, `${SITE} b`]);
    await survey(two);
    expect(seen).toHaveLength(3);
  });

  it('keeps a rejection', async () => {
    let times = 0;
    const survey = perRun(async () => { times += 1; throw new Error('no'); });
    const { ctx } = context({});
    await expect(survey(ctx)).rejects.toThrow('no');
    await expect(survey(ctx)).rejects.toThrow('no');
    expect(times).toBe(1);
  });
});

describe('isHidden', () => {
  it.each(['<p hidden>', '<p aria-hidden="TRUE">', '<p inert>'])('is true for %s', (html) => {
    expect(isHidden(elements(parseHtml(html))[0]!)).toBe(true);
  });

  it('is false for an element in plain view', () => {
    expect(isHidden(elements(parseHtml('<p aria-hidden="false">'))[0]!)).toBe(false);
  });
});

describe('reasonOf', () => {
  it('adds the cause, unless the message has said it', () => {
    const cause = new Error('refused');
    expect(reasonOf(new Error('fetch failed', { cause }))).toBe('fetch failed: refused');
    expect(reasonOf(new Error('refused', { cause }))).toBe('refused');
    const inner = new Error('fetch failed', { cause });
    expect(reasonOf(new Error(reasonOf(inner), { cause: inner }))).toBe('fetch failed: refused');
    expect(reasonOf('text')).toBe('text');
  });
});
