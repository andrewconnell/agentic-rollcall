import { describe, expect, it, vi } from 'vitest';
import { MISSING_PATH, parseHtml, type Page } from '../../src/own/check.ts';
import type { Fetched } from '../../src/own/fetcher.ts';
import { copyCheck, markdownCopy } from '../../src/own/markdown-copy.ts';
import { context, HUGE, SITE, type Canned } from '../rules/context.ts';

const HTML = '<!doctype html><title>a</title>';
const LINKED = `${HTML}<link rel="alternate" type="text/markdown" href="/md/a">`;
const SHELL = { body: HTML, type: 'text/html' };
const MISSING = `${MISSING_PATH}.md`;
const md = (body: string) => ({ body, type: 'text/markdown' });
const negotiates = (body: string): Canned => (_agent, headers) => (headers.get('accept') === 'text/markdown' ? md(body) : SHELL);

function fetched(url: string, body: string, over: Partial<Fetched> = {}): Fetched {
  return {
    url, finalUrl: url, status: 200, headers: new Headers({ 'content-type': 'text/markdown' }), body,
    bytes: body.length, truncated: false, redirects: [], waited: 0, ...over,
  };
}
const pageOf = (html: string): Page => ({ url: `${SITE}a`, response: fetched(`${SITE}a`, html), html: parseHtml(html) });
const find = (files: Record<string, Canned>, html = LINKED) => markdownCopy(pageOf(html), context(files).ctx);

describe('markdownCopy', () => {
  it.each([
    ['a derived address', { '/a/index.md': md('# D'), '/a': negotiates('# N'), '/md/a': md('# L') }, '# D', 'a/index.md'],
    ['the address of the page', { '/a': negotiates('# N'), '/md/a': md('# L') }, '# N', 'a'],
    ['the address that the page links to', { '/a': SHELL, '/md/a': md('# L') }, '# L', 'md/a'],
    ['the end of a redirect', { '/a.md': { to: '/b.md' }, '/b.md': md('# B') }, '# B', 'b.md'],
  ])('finds it at %s', async (_, files, text, path) => {
    const copy = await find(files);
    expect(copy).toMatchObject({ url: SITE + path, text, response: { status: 200 } });
    expect(copy!.markdown.lines).toEqual([{ kind: 'text', text, start: 0 }]);
  });

  it('asks no other site', async () => {
    const elsewhere = LINKED.replace('/md/a', 'https://b.test/a.md');
    const { ctx, asked } = context({ 'https://b.test/a.md': md('# T') });
    await expect(markdownCopy(pageOf(elsewhere), ctx)).resolves.toBeNull();
    expect(asked.every((url) => url.startsWith(SITE))).toBe(true);
  });

  it('asks on after an address that could not be read', async () => {
    await expect(find({ '/a.md': { status: 503 }, '/md/a': md('# L') })).resolves.toMatchObject({ text: '# L' });
  });

  it('throws the first reason when no place has one', async () => {
    await expect(find({ '/a.md': { status: 503 }, '/a': new Error('reset') })).rejects.toThrow('a.md answered 503');
    await expect(find({ '/a.md': HUGE })).rejects.toThrow('larger than 5 MB');
  });

  const everywhere = (answer: Canned) => ({ '/a.md': answer, '/a/index.md': answer, '/a': answer, '/md/a': answer, [MISSING]: answer });
  it.each([
    ['an HTML shell', SHELL],
    ['a JSON body', { body: '{"error": "# no"}', type: 'application/json' }],
    ['a markdown notice', md('# Page not found\n\nTry the search.')],
    ['its home page as markdown', md('# Welcome')],
  ])('finds none on a site that answers every address with %s', async (_, answer) => {
    await expect(find(everywhere(answer))).resolves.toBeNull();
  });

  it.each([
    ['# 404', false], ['## Error 404: gone', false], ['# Not Found.', false], ['---\na: 1\n---\n# Page not found #', false],
    ['# 4040 things', true], ['# Not found errors', true], ['404 not found', true],
    [`# Page not found\n${'x'.repeat(1982)}`, false], [`# Page not found\n${'x'.repeat(1983)}`, true],
  ])('takes %j for a copy: %s', async (text, copy) => {
    expect(await find({ '/a.md': md(text) }) !== null).toBe(copy);
  });

  it.each([{ status: 500 }, { ...md('# T'), status: 404 }, new Error('reset')])(
    'compares with no answer of %o for an address that no site has', async (answer) => {
      await expect(find({ '/a.md': md('# T'), [MISSING]: answer })).resolves.toMatchObject({ text: '# T' });
    },
  );

  it('looks once for all checks of a page', async () => {
    const { ctx, asked } = context({ '/a.md': md('# T') });
    const page = pageOf(HTML);
    const [one, other] = await Promise.all([markdownCopy(page, ctx), markdownCopy(page, ctx)]);
    expect(one).not.toBeNull();
    expect(other).toBe(one);
    expect(asked).toEqual([`${SITE}a.md`, SITE.slice(0, -1) + MISSING]);
  });

  it('asks once in a run for an address that no site has', async () => {
    const { ctx, asked } = context({ '/a.md': md('# T') });
    await markdownCopy(pageOf(HTML), ctx);
    await markdownCopy(pageOf(HTML), ctx);
    expect(asked.filter((url) => url.endsWith(MISSING))).toHaveLength(1);
  });
});

describe('copyCheck', () => {
  const judge = vi.fn(() => ({ status: 'pass' as const, message: 'judged' }));
  const check = copyCheck('markdown-size', judge);
  if (check.judges !== 'page') throw new Error('no page check');

  it('judges the copy of a page', async () => {
    const { ctx } = context({ '/a.md': md('# T') });
    await expect(check.run(pageOf(HTML), ctx)).resolves.toEqual({ status: 'pass', message: 'judged' });
    expect(judge).toHaveBeenLastCalledWith(expect.objectContaining({ url: `${SITE}a.md`, text: '# T' }), ctx, `${SITE}a`);
  });

  it('skips a page without one', async () => {
    await expect(check.run(pageOf(HTML), context({}).ctx)).resolves.toEqual({
      status: 'skip', message: `${SITE}a has no markdown version`,
    });
  });

  it('judges a listed page that is markdown', async () => {
    const { ctx } = context({});
    await expect(check.judgeUnread!(fetched(`${SITE}b.md`, '# T'), ctx)).resolves.toMatchObject({ status: 'pass' });
    expect(judge).toHaveBeenLastCalledWith(expect.objectContaining({ url: `${SITE}b.md`, text: '# T' }), ctx, `${SITE}b.md`);
  });

  it.each([
    ['a PDF', { headers: new Headers({ 'content-type': 'application/pdf' }) }],
    ['a page of another origin', { finalUrl: 'https://b.test/b.md' }],
    ['a file over 5 MB', { truncated: true }],
    ['an error', { status: 404 }],
  ])('leaves %s to the engine', async (_, over) => {
    await expect(check.judgeUnread!(fetched(`${SITE}b.md`, '# T', over), context({}).ctx)).resolves.toBeNull();
  });
});
