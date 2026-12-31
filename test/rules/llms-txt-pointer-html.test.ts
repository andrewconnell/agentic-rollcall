import { describe, expect, it } from 'vitest';
import { judgePage, SITE, type Canned } from './context.ts';

const INDEX: Record<string, Canned> = { '/llms.txt': { body: '# A' } };
const judge = (html: string, headers: Record<string, string> = {}, files = INDEX) =>
  judgePage('llms-txt-pointer-html', html, headers, { files });
const words = (length: number): string => `<p>${'x'.repeat(length)}</p>`;
const page = (body: string): string => `<html><head><title>a</title></head><body>${body}</body></html>`;

describe('llms-txt-pointer-html', () => {
  it.each([
    '<a href="/llms.txt">Index</a>', '<nav><a href="llms.txt"></a></nav>', '<p>See /llms.txt.</p>',
    '<div class="sr-only">For agents: <a href="https://b.test/docs/llms.txt">x</a></div>',
  ])('passes %s near the start', async (part) => {
    await expect(judge(page(part + words(60_000)))).resolves.toEqual({
      status: 'pass', message: `${SITE} points to llms.txt near the start of its text`,
    });
  });

  it.each([
    [`${words(60_000)}<footer><a href="/llms.txt">llms</a></footer>`], [`${words(60_000)}<p>/llms.txt</p>`],
  ])('warns about a late pointer', async (body) => {
    await expect(judge(page(body))).resolves.toEqual({
      status: 'warn', message: `${SITE} points to llms.txt only after 60000 characters of text`,
    });
  });

  it.each([[5_000, 'pass'], [5_001, 'warn']])('judges a link after %i characters as %s', async (before, status) => {
    await expect(judge(page(`${words(before)}<a href="/llms.txt">i</a>${words(40_000)}`))).resolves.toMatchObject({ status });
  });

  it('warns about the name alone', async () => {
    await expect(judge(page('<p>We have an llms.txt file.</p>'))).resolves.toEqual({
      status: 'warn', message: `${SITE} names llms.txt, but gives no path or link to it`,
    });
  });

  it.each([
    ['a comment', page('<!-- for agents: /llms.txt -->')],
    ['the head', '<html><head><link rel="alternate" href="llms.txt"></head><body></body></html>'],
    ['a hidden element', page('<div hidden><a href="llms.txt">x</a></div>')],
    ['a script', page('<script>const i = "/llms.txt";</script>')],
  ])('warns about a mention only in %s', async (_, html) => {
    await expect(judge(html)).resolves.toEqual({
      status: 'warn', message: `${SITE} has llms.txt only where a reader of the page does not see it`,
    });
  });

  it('warns about a mention only in the Link header', async () => {
    await expect(judge(page(''), { link: '<llms.txt>; rel="help"' })).resolves.toMatchObject({ status: 'warn' });
  });

  it.each(['', '<a href="/llms.txtx">x</a><a>y</a><p>llms-full.txt</p>', '<a href="http://[">x</a>'])(
    'fails %j', async (body) => {
      await expect(judge(page(body), { link: '</a.css>; rel=preload' })).resolves.toEqual({
        status: 'fail', message: `${SITE} does not mention llms.txt`,
      });
    },
  );

  it('skips a site without llms.txt', async () => {
    await expect(judge(page(''), {}, {})).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining('no llms.txt to point to'),
    });
  });

  it('reads a deeply nested page', async () => {
    await expect(judge(`${'<div>'.repeat(100_000)}<a href=/llms.txt>x</a>`)).resolves.toMatchObject({ status: 'pass' });
  });
});
