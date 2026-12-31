import { describe, expect, it } from 'vitest';
import {
  markdownAt, markdownKind, markdownLinks, markdownUrls, negotiated, proseLines,
} from '../../src/own/markdown.ts';
import { context, HUGE, SITE } from '../rules/context.ts';

describe('proseLines', () => {
  it('gives the lines with text, trimmed, without fenced code', () => {
    expect(proseLines('  a \r\n\n```\nb\n~~~\n```\n~~~\nc\n~~~\nd')).toEqual(['a', 'd']);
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
