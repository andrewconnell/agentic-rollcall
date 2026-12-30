import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (meta: string, tag?: string) => judgePage(
  'indexing-allowed', `<html><head>${meta}</head><body></body></html>`,
  tag === undefined ? {} : { 'x-robots-tag': tag },
);
const robots = (content: string) => `<meta name="robots" content="${content}">`;
const passed = { status: 'pass', message: 'no robots directive hides the page or bars quoting it' };

describe('indexing-allowed', () => {
  it.each(['', '<meta charset="utf-8">', robots('index, follow'), robots('max-snippet:-1, max-image-preview:none'), '<meta name="robots">',
    '<meta name="description" content="noindex">', `<template>${robots('noindex')}</template>`,
    `<noscript>${robots('noindex')}</noscript>`])('passes %s', async (meta) => {
    await expect(run(meta)).resolves.toEqual(passed);
  });

  it.each(['all', 'max-image-preview: none', 'unavailable_after: 25 Jun 2030', 'otherbot: index'])(
    'passes X-Robots-Tag: %s', async (tag) => {
      await expect(run('', tag)).resolves.toEqual(passed);
    });

  it.each(['noindex', 'NOINDEX, nofollow', 'none', 'nosnippet', 'max-snippet: 0'])(
    'fails a robots meta of %s', async (content) => {
      await expect(run(robots(content))).resolves.toEqual({
        status: 'fail', message: `<meta name="robots"> says ${content}`,
      });
    });

  it('reads the name in any case, and every robots meta', async () => {
    await expect(run(`${robots('all')}<META NAME="Robots" CONTENT="noindex">`)).resolves.toEqual({
      status: 'fail', message: '<meta name="robots"> says noindex',
    });
  });

  it.each(['googlebot', 'googlebot-news', 'bingbot', 'GoogleBot'])('fails a noindex meta for %s', async (name) => {
    await expect(run(`${robots('all')}<meta name="${name}" content="noindex">`)).resolves.toEqual({
      status: 'fail', message: `<meta name="${name.toLowerCase()}"> says noindex`,
    });
  });

  it.each(['noindex', 'googlebot: noindex', 'nofollow, none', 'googlebot: max-snippet:0'])(
    'fails X-Robots-Tag: %s', async (tag) => {
      await expect(run('', tag)).resolves.toEqual({ status: 'fail', message: `X-Robots-Tag says ${tag}` });
    });

  it('names both when both have it', async () => {
    await expect(run(robots('noindex'), 'nosnippet')).resolves.toEqual({
      status: 'fail', message: '<meta name="robots"> says noindex and X-Robots-Tag says nosnippet',
    });
  });
});
