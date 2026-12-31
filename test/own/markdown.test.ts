import { describe, expect, it } from 'vitest';
import {
  linksOf, markdownAt, markdownKind, markdownLinks, markdownUrls, negotiated, plainText, proseLines, readMarkdown,
} from '../../src/own/markdown.ts';
import { context, HUGE, SITE } from '../rules/context.ts';

describe('proseLines', () => {
  it('gives the lines with text, trimmed, without fenced code', () => {
    expect(proseLines('  a \r\n\n```\nb\n~~~\n```\n~~~\nc\n~~~\nd')).toEqual(['a', 'd']);
  });
});

// the kind of each line, by its first letter: text, code, fence (F), raw, front (Y)
const LETTERS = { text: 't', code: 'c', fence: 'F', raw: 'r', front: 'Y' };
const kinds = (text: string): string => readMarkdown(text).lines.map((line) => LETTERS[line.kind]).join('');
const open = (text: string): number[] => readMarkdown(text).fences.filter((each) => !each.closed).map((each) => each.line);

describe('readMarkdown', () => {
  it('gives each line as written, and where it starts', () => {
    const text = '\uFEFFa\r\n b\rc\n';
    const { lines } = readMarkdown(text);
    expect(lines.map((line) => line.text)).toEqual(['a', ' b', 'c', '']);
    expect(lines.map((line) => line.start)).toEqual([1, 4, 7, 9]);
  });

  it('gives the fences with their line and info', () => {
    expect(readMarkdown('a\n\n```` md title="x" \n```\n````\n~~~').fences).toEqual([
      { line: 3, info: 'md title="x"', closed: true, doubtful: false, listed: false },
      { line: 6, info: '', closed: false, doubtful: false, listed: false },
    ]);
  });

  it.each([
    // fences
    ['````md\n```js\nx\n```\n````\nt', 'FcccFt'],
    ['```\r\nx\r\n```\r\nt', 'FcFt'],
    ['```\n~~~\n``\n``` js\n```\nt', 'FcccFt'],
    ['~~~ a`b\nx\n~~~~  \nt', 'FcFt'],
    ['```js```\nt', 'tt'],
    ['1. a\n   ```js\n   x\n   ```\nt', 'tFcFt'],
    ['- a\n  - b\n\n        ```\n        x\n        ```\n- ```\n  y\n  ```', 'tttFcFFcF'],
    ['<Tabs>\n  <Tab title="a">\n    ```js\n    x\n    ```\n  </Tab>\n</Tabs>', 'ttFcFtt'],
    ['> ```\n> x\n> ```\n> t', 'FcFt'],
    ['> ```\n> x\nt', 'Fct'],
    ['> > ```\n> > x\n> ```\nt', 'FcFt'],
    ['```\n> ```\n```', 'FcF'],
    // front matter
    ['---\na: 1\n---\nt', 'YYYt'],
    ['---\na: 1\n...  \n---', 'YYYt'],
    ['---\na\n```\nx\n```', 'ttFcF'],
    [`---\n${'a\n'.repeat(200)}---`, 't'.repeat(202)],
    [`---\n${'a: 1\n'.repeat(199)}---`, 'Y'.repeat(201)],
    // two thematic breaks around ordinary text are no front matter
    ['---\ntext\n---\nt', 'tttt'],
    ['---\n\n# Title\n\n---', 'ttttt'],
    ['---\nsee https://a.test\nMore of this: that\n---', 'tttt'],
    ['---\n  a: 1\n---', 'ttt'],
    ['---\n# about\ntitle: a\ntags:\n  - b\n---\nt', 'YYYYYYt'],
    ['---\n"og:title": a\n---', 'YYY'],
    ['---\nÜberschrift: a\n---', 'YYY'],
    ['---\n标题: a\n---', 'YYY'],
    ['---\nsidebar_position:\t2\n---', 'YYY'],
    // raw blocks
    ['<!--\n```\n-->\nt', 'rrrt'],
    ['<!-- a -->\nt', 'rt'],
    ['<!--\n```\n--> t\n```\n```', 'tttFF'],
    ['<!-- a\n```\n```', 'tFF'],
    ['<pre>\n```\n</PRE> t\nt', 'rrrt'],
    ['  <script src="a">\n```\n</script>\nt', 'rrrt'],
    ['<Script src="a" />\n```\nx\n```\n<script>\n</script>', 'tFcFrr'],
    ['<pre>\n```\n```\n<pre>', 'tFFt'],
    ['<prefix>\nt\n</pre>', 'ttt'],
    ['    <pre>\n</pre>', 'tt'],
    // indented code
    ['t\n\n    x\n\n    y\nt', 'ttctct'],
    ['t\n\n\tx\n    y\nt\n    t', 'ttcctt'],
    ['> t\n>\n>     x\n> t', 'ttct'],
    ['- a\n\n    b\n\n      x\n      y\n\n- c', 'ttttcctt'],
    ['- a\n  - b\n\n  c\n\n      x', 'tttttc'],
    ['- a\n\n        - b', 'ttt'],
    ['10. a\n\n b', 'ttt'],
    ['-     x\n\n  b', 'ttt'],
    ['- a\n\nt\n\n    x', 'ttttc'],
    ['t\n\n    - x', 'ttc'],
    ['    t\n\n    t', 'ttt'],
    ['=== "Python"\n\n    t\n\nt\n\n    x', 'ttttttc'],
    ['<Tab>\n\n    t\n\n</Tab>\n\n    x', 'ttttttc'],
    ['<b>a</b>\n\n    x', 'ttc'],
  ])('reads %j as %s', (text, expected) => {
    expect(kinds(text)).toBe(expected);
  });

  it.each([
    ['```markdown\n```js\nx\n```\n```\nt', [5]],
    ['> ```\n> x\nt', []],
    ['> ```\n> x', [1]],
    ['````\n```', [1]],
  ])('finds the open fences of %j', (text, lines) => {
    expect(open(text)).toEqual(lines);
  });

  it.each([
    ['t\n    ```', true],
    ['\t```', true],
    ['>     ```', true],
    ['   ```', false],
    ['- a\n    ```', false],
    ['1) a\nt\n    ```', true],
    ['-     ```', false],
    ['1.a\n    ```', true],
  ])('takes the indented fence of %j as doubtful: %s', (text, doubtful) => {
    expect(readMarkdown(text).fences).toMatchObject([{ doubtful }]);
  });

  it.each([
    ['- ```\nx', true], ['1. a\n\n   ```\nx', true], ['- a\n  - b\n\n  ```\nx', true],
    ['- a\n\n```\nx', false], ['```\nx', false], ['- a\n\n ```\nx', false],
  ])('knows whether the fence of %j is in a list item: %s', (text, listed) => {
    expect(readMarkdown(text).fences).toMatchObject([{ listed }]);
  });
});

const links = (text: string) => linksOf(readMarkdown(text)).map(({ form, text: shown, address, start }) => [form, shown, address, start]);

describe('linksOf', () => {
  it.each([
    ['a\n[`b`](/x "https://t.test") [c](/x)', [['inline', '`b`', '/x', 2], ['inline', 'c', '/x', 29]]],
    ['[![logo](https://a.test/i.png)](/home)', [['inline', '![logo](https://a.test/i.png)', '/home', 0]]],
    ['![logo](https://a.test/i.png)', []],
    ['[https://a.test](/x)', [['inline', 'https://a.test', '/x', 0]]],
    ['  [b]: /x "t"\n[c]: <d e>\n[f]: /g', [['reference', 'b', '/x', 2], ['reference', 'c', 'd e', 14], ['reference', 'f', '/g', 25]]],
    ['[^1]: /x', []],
    ['[b]: words that follow', []],
    ['    [b]: /x', []],
    ['see <https://a.test/(b)> or https://a.test/c.', [['bare', '', 'https://a.test/(b)', 4], ['bare', '', 'https://a.test/c', 28]]],
    ['**https://a.test/b** https://', [['bare', '', 'https://a.test/b', 2]]],
    ['|HTTP://a.test/b|', [['bare', '', 'HTTP://a.test/b', 1]]],
    ['見 https://a.test/b。続き', [['bare', '', 'https://a.test/b', 2]]],
    ['<a class="b" href="/x"><b>T</b></a> <A HREF=\'/y\'>U <a href=/z>', [
      ['html', '<b>T</b>', '/x', 0], ['html', '', '/y', 36], ['html', '', '/z', 51]]],
    ['<a href="https://a.test">https://a.test</a> https://b.test', [
      ['html', 'https://a.test', 'https://a.test', 0], ['bare', '', 'https://b.test', 44]]],
    ['<a href="/x"><a href="/y">b</a>', [['html', '<a href="/y">b', '/x', 0], ['html', 'b', '/y', 13]]],
    ['<a name="b"></a> <img src="https://a.test/i.png"> <abbr href="/x">', []],
    ['``[a](/x) ` [b](/y)`` [c](/z)', [['inline', 'c', '/z', 22]]],
    ['` [a](/x) `` [b](/y)', [['inline', 'a', '/x', 2], ['inline', 'b', '/y', 13]]],
    ['`a` ``b`` `c` [d](/x)', [['inline', 'd', '/x', 14]]],
    ['````md\n```\n[a](/x)\n```\n[b](/y)\n````\n[c](/z)', [['inline', 'c', '/z', 36]]],
    ['a\n\n    [b](/x)\n\n[c](/y)', [['inline', 'c', '/y', 16]]],
    ['<!--\n[a](/x)\n--> [b](/y)', [['inline', 'b', '/y', 17]]],
    ['<pre>\n[a](/x)\n</pre>', []],
    ['---\na: https://a.test\n---', []],
  ])('reads %j', (text, expected) => {
    expect(links(text)).toEqual(expected);
  });

  it.each([
    ...['`', '[', '<a ', '>', '- ', '<a href=x>', '[](/x "', '<', '<!--', 'https://', '.', '](/x)', '<a href="', '` `` '].map((part) => part.repeat(100_000)),
    `${'['.repeat(50_000)}${'](/x)'.repeat(50_000)}`,
    `[a](/x${' '.repeat(100_000)}`,
    `[a]: /x${' '.repeat(100_000)}y`,
    `<a${'a'.repeat(100_000)}`,
    `https://a.test/${'.'.repeat(100_000)}a`,
    '- \n'.repeat(100_000), '> ```\n\n'.repeat(50_000), '<!--\n'.repeat(100_000), '<pre>\n'.repeat(100_000),
    '  '.repeat(300) + '- \n'.repeat(1000),
  ].map((text): [string, string] => [`${text.slice(0, 12)}...${text.slice(-4)}`, text]))('reads %j quickly', (_, text) => {
    const start = Date.now();
    const markdown = readMarkdown(text);
    linksOf(markdown);
    plainText(markdown);
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

describe('plainText', () => {
  it.each([
    ['See [the `docs`](/x "t") and [![a logo](/l.png)](/h) ![b](/c)!', 'See the `docs` and a logo b!'],
    ['[a](<b c>)', 'a'],
    ['<Tab title="Python">', '  Python'],
    ["<Card label='A' href=\"/x\">wor<b>d</b></Card>", ' word  A'],
    ['<td>a</td><td>b</td>', ' a  b '],
    ['`Array<string>` and <https://a.test>', '`Array<string>` and <https://a.test>'],
    ['a &amp; b', 'a & b'],
    ['---\na: 1\n---\n```js\n  x &amp; <b>\n```\nt', '\n\n\n\n  x &amp; <b>\n\nt'],
    ['a <!-- b\nc --> d', 'a       \n      d'],
    ['[a]: /x\n[a][a]', '\n[a][a]'],
  ])('gives what a reader sees of %j', (text, expected) => {
    expect(plainText(readMarkdown(text))).toBe(expected);
  });

  it('gives the text of raw blocks without comments and scripts', () => {
    const text = '<!-- a -->\n<pre>b <i>c</i>\n[d](/x)</pre>\n<script>\ne\n</script>\n<style>f</style>';
    expect(plainText(readMarkdown(text)).split(/\s+/).filter(Boolean)).toEqual(['b', 'c', 'd']);
  });
});

describe('markdownLinks', () => {
  it.each([
    ['[a](/x) and [b](https://b.test/y)', ['/x', 'https://b.test/y']],
    ['[a](/x_(y))', ['/x_(y)']],
    ['[a](<b c>)', ['b c']],
    ['[a](/x "title")', ['/x']],
    ['[a]( /x )', ['/x']],
    ['[a [new]](/x)', ['/x']],
    ['[![logo](/logo.png)](/home)', ['/home']],
    ['![logo](/logo.png)', []],
    ['[a](/x) [b](/x)', ['/x']],
    ['[`a`](/x), written `[text](address)`', ['/x']],
    ['```\n[a](/x)\n```', []],
    ['<!-- [a](/x) --> [b](/y)', ['/y']],
    ['[a](/x) <!--\n[b](/y)\n--> [c](/z)', ['/x', '/z']],
    ['`<!--` [a](/x) `-->`', ['/x']],
    ['```\n<!--\n```\n[a](/x) -->', ['/x']],
    ['<!-- never closed [a](/x)', ['/x']],
    ['(y) ](/x) [a] (/x) [a]() [a](/x', []],
    ['[a](/x_((y)))', []],
  ])('reads %j', (text, links) => {
    expect(markdownLinks(text)).toEqual(links);
  });

  it.each(['[', '[](', '[](<', '[]( (x)', '[]([)](', '`', '<!--', '<!---->'])('reads a long line of %j quickly', (part) => {
    const start = Date.now();
    markdownLinks(part.repeat(100_000 / part.length));
    expect(Date.now() - start).toBeLessThan(2000);
  });
});

describe('markdownKind', () => {
  const kind = async (answer: { body?: string; type?: string; status?: number }) => {
    const { ctx } = context({ '/a': answer });
    return markdownKind(await ctx.fetcher.get(`${SITE}a`));
  };

  it.each([
    [{ body: 'words', type: 'text/markdown; charset=utf-8' }, 'typed'],
    [{ body: 'words', type: 'text/x-markdown' }, 'typed'],
    [{ body: '# Title', type: 'text/plain' }, 'untyped'],
    [{ body: 'See [a](/a).', type: 'application/octet-stream' }, 'untyped'],
    [{ body: '###### Six', type: '' }, 'untyped'],
    [{ body: '# Title', type: 'text/html' }, 'untyped'],
    [{ body: 'words', type: 'text/plain' }, null],
    [{ body: `${'word\n'.repeat(100)}# Late`, type: 'text/plain' }, null],
    [{ body: '```\n# code\n```', type: 'text/plain' }, null],
    [{ body: 'see [a](/x)', type: 'text/plain' }, 'untyped'],
    [{ body: 'see https://a.test', type: 'text/plain' }, null],
    [{ body: '{"# a": 1}', type: 'application/json' }, null],
    [{ body: '<!doctype html><title>a</title>\n# Title', type: 'text/html' }, null],
    [{ body: '<!DOCTYPE html>', type: 'text/markdown' }, null],
    [{ body: ' \n', type: 'text/markdown' }, null],
    [{ body: '# Title', type: 'text/markdown', status: 404 }, null],
  ])('reads %o as %s', async (answer, expected) => {
    await expect(kind(answer)).resolves.toBe(expected);
  });
});

describe('markdownUrls', () => {
  it.each([
    ['', ['index.md', 'index.html.md']],
    ['a/', ['a/index.md', 'a.md', 'a/index.html.md']],
    ['a', ['a.md', 'a/index.md']],
    ['a.html?x=1#y', ['a.md', 'a.html.md']],
    ['a.HTM', ['a.md', 'a.HTM.md']],
  ])('derives from /%s', (path, urls) => {
    expect(markdownUrls(SITE + path)).toEqual(urls.map((each) => SITE + each));
  });
});

const MD = { body: '# T', type: 'text/markdown' };
const SHELL = { body: '<!doctype html><title>a</title>', type: 'text/html' };

describe('negotiated', () => {
  it('keeps little of an HTML page', async () => {
    const { ctx } = context({ '/a': { body: `${SHELL.body}${'x'.repeat(1024 * 1024)}`, type: 'text/html' } });
    const { response, kind } = await negotiated(ctx, `${SITE}a`);
    expect(kind).toBeNull();
    expect(response.body.length).toBeLessThanOrEqual(64 * 1024);
  });

  it('asks for markdown', async () => {
    const { ctx } = context({ '/a': (_agent, headers) => (headers.get('accept') === 'text/markdown' ? MD : SHELL) });
    await expect(negotiated(ctx, `${SITE}a`)).resolves.toMatchObject({ kind: 'typed' });
  });

  it('cannot read a busy server or a file over 5 MB', async () => {
    const { ctx } = context({ '/busy': { status: 503 }, '/huge': HUGE });
    await expect(negotiated(ctx, `${SITE}busy`)).rejects.toThrow('answered 503');
    await expect(negotiated(ctx, `${SITE}huge`)).rejects.toThrow('larger than 5 MB');
  });
});

describe('markdownAt', () => {
  it('stops at the first address with markdown', async () => {
    const { ctx, asked } = context({ '/a.md': MD });
    await expect(markdownAt(ctx, `${SITE}a`)).resolves.toMatchObject({ url: `${SITE}a.md` });
    expect(asked).toEqual([`${SITE}a.md`]);
  });

  it('asks on after an address that could not be read', async () => {
    const { ctx } = context({ '/a.md': new Error('reset'), '/a/index.md': MD });
    await expect(markdownAt(ctx, `${SITE}a`)).resolves.toMatchObject({ url: `${SITE}a/index.md` });
  });

  it.each([
    [{ status: 429 }, 'answered 429'],
    [new Error('reset'), 'reset'],
    [HUGE, 'larger than 5 MB'],
  ])('throws the first reason when no later address has markdown', async (first, why) => {
    const { ctx } = context({ '/a.md': first, '/a/index.md': { status: 500 } });
    await expect(markdownAt(ctx, `${SITE}a`)).rejects.toThrow(why);
  });

  it('finds none on a site that answers every address with its shell', async () => {
    const { ctx } = context({ '/a.md': SHELL, '/a/index.md': { to: '/a' }, '/a': SHELL });
    await expect(markdownAt(ctx, `${SITE}a`)).resolves.toBeNull();
  });
});
