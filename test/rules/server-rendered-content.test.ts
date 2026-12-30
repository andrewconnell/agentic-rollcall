import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('server-rendered-content', html);

const short = (count: number) => ({
  status: 'fail', message: `the HTML has ${count} characters of text, fewer than 200`,
});
const long = (count: number) => ({ status: 'pass', message: `the HTML has ${count} characters of text` });

describe('server-rendered-content', () => {
  it('passes a body with 200 characters', async () => {
    await expect(run(`<body><p>${'a'.repeat(200)}</p></body>`)).resolves.toEqual(long(200));
  });

  it('fails a body with 199', async () => {
    await expect(run(`<body><p>${'a'.repeat(199)}</p></body>`)).resolves.toEqual(short(199));
  });

  it('counts runs of white space as one, and no text a reader does not see', async () => {
    const hidden = `<script>${'s'.repeat(300)}</script><noscript>${'n'.repeat(300)}</noscript>`
      + `<template><p>${'t'.repeat(300)}</p></template><style>${'c'.repeat(300)}</style>`;
    await expect(run(`<body>\n  <p>ab   \n\n cd</p>\n  ${hidden}</body>`)).resolves.toEqual(short(5));
  });

  it('counts none of the head', async () => {
    const html = `<html><head><title>${'t'.repeat(300)}</title></head><body><div id="root"></div></body></html>`;
    await expect(run(html)).resolves.toEqual(short(0));
  });

  it('judges a document with no html or body element', async () => {
    const before = `<!DOCTYPE html><head><title>T</title></head><title>${'t'.repeat(300)}</title>`;
    await expect(run(`${before}<p>${'a'.repeat(200)}`)).resolves.toEqual(long(200));
    await expect(run('')).resolves.toEqual(short(0));
  });

  it('counts the text after a head that is left open', async () => {
    const head = '<head><meta charset="utf-8"><link rel="icon"><base href="/"><title>T</title><script>s</script>';
    await expect(run(`${head}<style>c</style><p>${'a'.repeat(250)}</p>`)).resolves.toEqual(long(250));
  });

  it('counts the body that an unclosed title holds', async () => {
    await expect(run(`<head><title>T</head><body><p>${'a'.repeat(200)}`)).resolves.toEqual(long(200));
  });
});
