import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('html-text-size', html);
const page = (body: string) => `<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`;

describe('html-text-size', () => {
  it.each([
    [50_000, 'pass', 'the page holds 50000 characters of text'],
    [50_001, 'warn', 'the page holds 50001 characters of text, more than 50000'],
    [100_000, 'warn', 'the page holds 100000 characters of text, more than 50000'],
    [100_001, 'fail', 'the page holds 100001 characters of text, more than 100000'],
  ])('judges %i characters as %s', async (count, status, message) => {
    await expect(run(page('a'.repeat(count)))).resolves.toEqual({ status, message });
  });

  it('counts by code point', async () => {
    await expect(run(page('𠀋'.repeat(50_000)))).resolves.toHaveProperty('status', 'pass');
  });

  it('counts no markup, no script, no style and no head', async () => {
    const big = 'a'.repeat(200_000);
    const html = `<html><head><title>${big}</title><style>${big}</style></head><body><a href="/${big}">x</a>`
      + `<script type="application/json">"${big}"</script><template>${big}</template><noscript>${big}</noscript></body></html>`;
    await expect(run(html)).resolves.toEqual({ status: 'pass', message: 'the page holds 1 characters of text' });
  });

  it('counts hidden text, which most converters keep', async () => {
    await expect(run(page(`<div hidden>${'a'.repeat(100_001)}</div>`))).resolves.toHaveProperty('status', 'fail');
  });
});
