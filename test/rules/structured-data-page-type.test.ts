import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';
import { BROKEN, ld } from './ld.ts';
import { HOSTILE, STATIC_PAGES } from './pages.ts';

const URL_ = 'https://a.test/post';
const run = (html: string, url = URL_) => judgePage('structured-data-page-type', html, {}, { url });
const article = '<meta property="article:published_time" content="2026-01-01">'
  + '<article><time datetime="2026-01-01">then</time></article>';
const product = '<meta property="og:type" content="product">';

describe('structured-data-page-type', () => {
  it.each(STATIC_PAGES)('does not fail %s', async (_name, html) => {
    await expect(run(html)).resolves.not.toHaveProperty('status', 'fail');
  });

  it('judges a hostile page of 4 MB at once', async () => {
    const started = Date.now();
    await run(HOSTILE);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it.each([
    [article + ld({ '@type': 'BlogPosting' })],
    [article + ld({ '@type': 'HowTo' })],
    [article + '<div itemtype="https://schema.org/Article">'],
    [article + '<div vocab="https://schema.org/" typeof="Article">'],
    [product + ld({ '@type': 'WebPage', mainEntity: { '@type': 'Product' } })],
  ])('passes a type that fits: %s', async (html) => {
    await expect(run(html)).resolves.toHaveProperty('status', 'pass');
  });

  it('passes a page of no known kind with a type of either set', async () => {
    await expect(run(ld({ '@type': 'Service' }))).resolves
      .toEqual({ status: 'pass', message: 'the structured data has the type Service' });
  });

  it.each(['', ld({ '@type': 'WebPage' }), BROKEN])('skips a page of no known kind: %s', async (html) => {
    await expect(run(html)).resolves
      .toEqual({ status: 'skip', message: 'no sign that the page is an article or a product page' });
  });

  it('warns when no type fits, and names the types', async () => {
    await expect(run(product + ld({ '@type': 'WebPage' }, { '@type': 'Article' }))).resolves.toEqual({
      status: 'warn',
      message: 'the page is a product page (its markup names a product), and its structured data has only WebPage, Article',
    });
  });

  it('fails a product page without structured data', async () => {
    await expect(run(product)).resolves.toEqual({
      status: 'fail', message: 'the page is a product page (its markup names a product) and has no structured data type',
    });
  });

  it('only warns about an article without structured data, as only its metadata says that it is one', async () => {
    await expect(run(article)).resolves.toEqual({
      status: 'warn', message: 'the page is an article (its metadata marks an article, and its one <article> has a date) and has no structured data type',
    });
  });

  it('warns in place of fail beside a broken block', async () => {
    await expect(run(article + BROKEN)).resolves.toEqual({
      status: 'warn',
      message: 'the page is an article (its metadata marks an article, and its one <article> has a date) and no structured data type was read;'
        + ' fix structured-data-valid first, as a block is broken',
    });
  });

  it('does not judge the root path as an article', async () => {
    await expect(run(article, 'https://a.test/')).resolves.toHaveProperty('status', 'skip');
  });
});
