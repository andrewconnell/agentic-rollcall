import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('server-rendered-content', html);

const short = (count: number) => ({
  status: 'fail', message: `the HTML has ${count} characters of text, fewer than 20`,
});
const some = (count: number) => ({
  status: 'warn', message: `the HTML has ${count} characters of text, fewer than 200`,
});
const long = (count: number) => ({ status: 'pass', message: `the HTML has ${count} characters of text` });
const scriptless = (count: number) => ({
  status: 'pass', message: `the HTML has ${count} characters of text; the page is short and has no script`,
});
const APP = '<script src="/app.js"></script>';

describe('server-rendered-content', () => {
  it('passes a body with 200 characters', async () => {
    await expect(run(`<body><p>${'a'.repeat(200)}</p></body>`)).resolves.toEqual(long(200));
  });

  it('warns about 20 to 199 characters on a page with a script, and fails fewer', async () => {
    const page = (count: number) => run(`<body><p>${'a'.repeat(count)}</p>${APP}</body>`);
    await expect(page(200)).resolves.toEqual(long(200));
    await expect(page(199)).resolves.toEqual(some(199));
    await expect(page(20)).resolves.toEqual(some(20));
    await expect(page(19)).resolves.toEqual(short(19));
  });

  it('fails an empty shell, and one that says it is loading', async () => {
    await expect(run(`<body><div id="root"></div>${APP}</body>`)).resolves.toEqual(short(0));
    await expect(run(`<body><div id="root">Loading…</div>${APP}</body>`)).resolves.toEqual(short(8));
  });

  it('counts a character of two code units as one', async () => {
    await expect(run(`<body>${'𠮷'.repeat(19)}${APP}</body>`)).resolves.toEqual(short(19));
    await expect(run(`<body>${'𠮷'.repeat(199)}${APP}</body>`)).resolves.toEqual(some(199));
  });

  it('passes a short page that has no script', async () => {
    await expect(run('<body><p>Hi</p></body>')).resolves.toEqual(scriptless(2));
  });

  it.each([
    '<script>render()</script>',
    APP,
    '<script type="">render()</script>',
    '<script type="module">render()</script>',
    '<script type=" Text/JavaScript ">render()</script>',
    '<script type="text/javascript; charset=utf-8">render()</script>',
    '<script type="application/x-ecmascript">render()</script>',
  ])('fails a short page that runs %s', async (script) => {
    await expect(run(`<head>${script}</head><body><p>Hi</p></body>`)).resolves.toEqual(short(2));
  });

  it.each([
    '<script type="application/ld+json">{}</script>',
    '<script type="application/json">{}</script>',
    '<script type="importmap">{}</script>',
    '<script type="speculationrules">{}</script>',
    '<noscript><script>render()</script></noscript>',
    '<template><script>render()</script></template>',
  ])('passes a short page where nothing runs: %s', async (script) => {
    await expect(run(`<body><p>Hi</p>${script}</body>`)).resolves.toEqual(scriptless(2));
  });

  it('counts runs of white space as one, and no text a reader does not see', async () => {
    const hidden = `<script>${'s'.repeat(300)}</script><noscript>${'n'.repeat(300)}</noscript>`
      + `<template><p>${'t'.repeat(300)}</p></template><style>${'c'.repeat(300)}</style>`;
    await expect(run(`<body>\n  <p>ab   \n\n cd</p>\n  ${hidden}</body>`)).resolves.toEqual(short(5));
  });

  it('counts none of the head', async () => {
    const html = `<html><head><title>${'t'.repeat(300)}</title></head><body><div id="root"></div>${APP}</body></html>`;
    await expect(run(html)).resolves.toEqual(short(0));
  });

  it('judges a document with no html or body element', async () => {
    const before = `<!DOCTYPE html><head><title>T</title></head><title>${'t'.repeat(300)}</title>`;
    await expect(run(`${before}<p>${'a'.repeat(200)}`)).resolves.toEqual(long(200));
    await expect(run('')).resolves.toEqual(scriptless(0));
  });

  it('counts the text of a body whose attribute ends in a slash', async () => {
    await expect(run(`<body data-x=/a/><p>${'a'.repeat(200)}</p>${APP}</body>`)).resolves.toEqual(long(200));
  });

  it('counts the text after a head that is left open', async () => {
    const head = '<head><meta charset="utf-8"><link rel="icon"><base href="/"><title>T</title><script>s</script>';
    await expect(run(`${head}<style>c</style><p>${'a'.repeat(250)}</p>`)).resolves.toEqual(long(250));
  });

  it('counts the body that an unclosed title holds', async () => {
    await expect(run(`<head><title>T</head><body><p>${'a'.repeat(200)}`)).resolves.toEqual(long(200));
  });
});
