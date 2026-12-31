import { describe, expect, it } from 'vitest';
import { parseHtml, type Page } from '../../src/own/check.ts';
import { readJsonLd } from '../../src/own/json-ld.ts';
import { editorial, pageKind } from '../../src/own/page-kind.ts';

const URL_ = 'https://a.test/post';
const page = (html: string, url = URL_, finalUrl = url): Page => (
  { url, html: parseHtml(html), response: { finalUrl } } as unknown as Page);
const kindOf = (html: string) => pageKind(page(html))?.kind ?? null;

const published = '<meta property="article:published_time" content="2026-01-01">';
const single = '<article><h1>A</h1><time datetime="2026-01-01">then</time></article>';

describe('pageKind', () => {
  it.each(['product', 'product.item', 'og:product', ' Product '])('takes og:type %s as a product', (type) => {
    expect(kindOf(`<meta property="og:type" content="${type}">`)).toBe('product');
  });

  it('takes a product price as a product, before any sign of an article', () => {
    expect(kindOf(`${published}<meta name="product:price:amount" content="5">`)).toBe('product');
  });

  it.each([published, '<meta name="article:published_time" content="2026-01-01">', single,
    '<article><header><h1>A</h1></header><p><time datetime="2026">x</time></p></article>'])(
    'takes %s as an article', (html) => {
      expect(kindOf(html)).toBe('article');
    });

  it.each([
    ['a WordPress About page', '<meta property="og:type" content="article"><article><h1>About</h1></article>'],
    ['a list page', `${single}${single}`],
    ['an empty publish date', '<meta property="article:published_time" content=" ">'],
    ['a time without datetime', '<article><h1>A</h1><time>now</time></article>'],
    ['no <h1>', '<article><h2>A</h2><time datetime="2026">x</time></article>'],
    ['a hidden <article>', `<div hidden>${single}</div>`],
    ['a hidden time', '<article><h1>A</h1><time hidden datetime="2026">x</time></article>'],
    ['meta elements without a name or content', '<meta charset="utf-8"><meta property="og:type">'],
    ['nothing', '<p>text</p>'],
  ])('knows no kind for %s', (_name, html) => {
    expect(kindOf(html)).toBeNull();
  });

  it.each([['https://a.test/', 'https://a.test/'], ['https://a.test/', 'https://a.test/en/'],
    ['https://a.test/en', 'https://a.test/']])('knows no kind for the root path (%s to %s)', (url, finalUrl) => {
    expect(pageKind(page(published, url, finalUrl))).toBeNull();
  });
});

describe('editorial', () => {
  const article = '<script type="application/ld+json">{"@type":"BlogPosting"}</script>';
  const why = (html: string, url = URL_) => editorial(page(html, url), readJsonLd(parseHtml(html), url));

  it('says why from the markup or from the JSON-LD', () => {
    expect(why(published)).toBe('it has article:published_time');
    expect(why(single)).toBe('its one <article> has a heading and a date');
    expect(why(article)).toBe('its structured data has a BlogPosting');
  });

  it('is null for the root path and for other pages', () => {
    expect(why(article, 'https://a.test/')).toBeNull();
    expect(why('<p>x</p>')).toBeNull();
    expect(why('<meta property="og:type" content="product">')).toBeNull();
  });
});
