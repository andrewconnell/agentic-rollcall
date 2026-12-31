import { describe, expect, it } from 'vitest';
import { judgePage, SITE, type Canned } from './context.ts';

const HTML = '<!doctype html><title>a</title>';
const MD = { body: '# T', type: 'text/markdown' };
const PAGE = `${SITE}a`;
const alternate = (href: string, rest = 'rel="alternate" type="text/markdown"') => `<link ${rest} href="${href}">`;
const run = (html: string, files: Record<string, Canned> = {}) =>
  judgePage('markdown-urls', html, {}, { url: PAGE, files });

describe('markdown-urls', () => {
  it('passes a derived address with markdown', async () => {
    await expect(run(HTML, { '/a.md': MD })).resolves.toEqual({
      status: 'pass', message: `${PAGE}.md is the markdown version`,
    });
  });

  it('passes markdown without its media type', async () => {
    await expect(run(HTML, { '/a/index.md': { body: '# T' } })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    'rel="alternate" type="text/markdown"', 'rel="Nofollow ALTERNATE" type="Text/Markdown; charset=utf-8"',
  ])('warns on a link to another address, %s', async (rest) => {
    await expect(run(alternate('/md/a.txt', rest), { '/md/a.txt': MD })).resolves.toEqual({
      status: 'warn',
      message: `no markdown address can be derived from ${PAGE}; the page links to ${SITE}md/a.txt`,
    });
  });

  it('cuts a long address in the message', async () => {
    const path = `/${'x'.repeat(5000)}`;
    const { message } = await run(alternate(path), { [path]: MD });
    expect(message.length).toBeLessThan(400);
  });

  it.each([['/md/', `${SITE}md/x.txt`], ['http://[', `${SITE}x.txt`]])('resolves the link with <base href="%s">', async (base, at) => {
    await expect(run(`<base href="${base}">${alternate('x.txt')}`, { [at]: MD }))
      .resolves.toMatchObject({ status: 'warn', message: expect.stringContaining(at) });
  });

  it.each([
    ['', {}],
    [alternate('/b', 'rel="alternate" type="text/html"'), { '/b': MD }],
    [alternate('/b', 'rel="preload" type="text/markdown"'), { '/b': MD }],
    ['<link rel="alternate" type="text/markdown">', {}],
    [alternate('https://b.test/a.md'), { 'https://b.test/a.md': MD }],
    [alternate('http://['), {}],
    [alternate('/b'), { '/b': { body: HTML, type: 'text/html' } }],
    [`<template>${alternate('/b')}</template>`, { '/b': MD }],
  ])('fails %j', async (html, files) => {
    await expect(run(html, files)).resolves.toEqual({
      status: 'fail', message: `no markdown version at an address derived from ${PAGE}, such as ${PAGE}.md`,
    });
  });

  it('fails a site that answers every address with its shell', async () => {
    const shell = { body: HTML, type: 'text/html' };
    await expect(run(HTML, { '/a.md': shell, '/a/index.md': shell })).resolves.toMatchObject({ status: 'fail' });
  });

  it('cannot judge an address or a linked file that the server was too busy for', async () => {
    await expect(run(HTML, { '/a.md': { status: 503 } })).rejects.toThrow('answered 503');
    await expect(run(alternate('/b'), { '/b': { status: 429 } })).rejects.toThrow('answered 429');
  });
});
