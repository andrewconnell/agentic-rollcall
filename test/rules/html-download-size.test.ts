import { describe, expect, it } from 'vitest';
import { judgePage, judgeUnread, MB } from './context.ts';

const run = (bytes: number) => judgePage('html-download-size', '<p>x</p>', {}, { response: { bytes } });
const truncated = { truncated: true, bytes: 5 * MB + 1, headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }) };

describe('html-download-size', () => {
  it('passes a document of 1,000,000 bytes', async () => {
    await expect(run(1_000_000)).resolves.toEqual({ status: 'pass', message: 'the HTML is 1000000 bytes' });
  });

  it('warns about a larger one', async () => {
    await expect(run(1_000_001)).resolves.toEqual({
      status: 'warn', message: 'the HTML is 1000001 bytes, more than 1000000',
    });
  });

  it('warns about a page over 5 MB', async () => {
    await expect(judgeUnread('html-download-size', truncated))
      .resolves.toEqual({ status: 'warn', message: 'the page is larger than 5 MB' });
  });

  it.each([
    ['a whole response', { ...truncated, truncated: false }],
    ['an error page', { ...truncated, status: 404 }],
    ['another origin', { ...truncated, finalUrl: 'https://b.test/' }],
    ['a file that is not HTML', { ...truncated, headers: new Headers({ 'content-type': 'application/pdf' }) }],
    ['a response without a type', { ...truncated, headers: new Headers() }],
  ])('leaves %s to the engine', async (_, response) => {
    await expect(judgeUnread('html-download-size', response)).resolves.toBeNull();
  });
});
