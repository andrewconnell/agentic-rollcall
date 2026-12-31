import { describe, expect, it } from 'vitest';
import { parseHtml, type Page } from '../../src/own/check.ts';
import { readJsonLd } from '../../src/own/json-ld.ts';
import { editorial, pageKind } from '../../src/own/page-kind.ts';

const URL_ = 'https://a.test/post';
const page = (html: string, url = URL_, finalUrl = url): Page => (
  { url, html: parseHtml(html), response: { finalUrl } } as unknown as Page);
const kindOf = (html: string) => pageKind(page(html))?.kind ?? null;

const published = '<meta property="article:published_time" content="2026-01-01">';
const ogArticle = '<meta property="og:type" content="article">';
const single = '<article><h1>A</h1><time datetime="2026-01-01">then</time></article>';

describe('pageKind', () => {
  it.each(['product', 'product.item', 'og:product', ' Product '])('takes og:type %s as a product', (type) => {
    expect(kindOf(`<meta property="og:type" content="${type}">`)).toBe('product');
  });

  it('takes a product price as a product, before any sign of an article', () => {
    expect(kindOf(`${published}<meta name="product:price:amount" content="5">`)).toBe('product');
  });

  const time = '<time datetime="2026-01-01">then</time>';

  it.each([
    `${ogArticle}<article>${time}</article>`,
    `${published}<article>${time}</article>`,
    `<meta name="article:published_time" content="2026-01-01"><article><span class="byline">Ada</span></article>`,
    `${published}<article><h1>A</h1><p>By Ada Lovelace</p></article>`,
    `${published}<main><header><h1>A</h1>${time}</header><article><p>x</p></article></main>`,
    `${published}<article>${time}<article>a comment</article></article>`,
  ])('takes %s as an article', (html) => {
    expect(kindOf(html)).toBe('article');
  });

  it.each([
    ['og:type article alone', ogArticle],
    ['article:published_time alone', published],
    ['an <article> with a date and no metadata', single],
    ['both metas and a bare <article>', `${published}${ogArticle}<article><h1>About</h1></article>`],
    ['both metas and no <article>', `${published}${ogArticle}${time}`],
    ['two <article> elements', `${published}${single}${single}`],
    ['an empty publish date', `<meta property="article:published_time" content=" ">${single}`],
    ['a time without datetime', `${published}<article><time>now</time></article>`],
    ['a hidden <article>', `${published}<div hidden>${single}</div>`],
    ['a hidden time', `${published}<article><time hidden datetime="2026">x</time></article>`],
    ['a date long before the article', `${published}${time}<p>a</p><p>b</p><article></article>`],
    ['a heading that starts like a byline', `${published}<article><h1>Von Hamburg aus in die Welt</h1></article>`],
    ['a sentence that starts like a byline', `${published}<article><h1>About</h1><p>By Hand, every day.</p></article>`],
    ['a class that only holds the word author', `${published}<article><ul><li class="menu-author">Ada</li></ul></article>`],
    ['a byline class in a menu', `${published}<article><nav><b class="author">Ada</b></nav></article>`],
    ['a byline class in a sidebar', `${published}<article><aside><b class="author">Ada</b></aside></article>`],
    ['a comment with a date and an author', `${published}<article><div class="comment"><span class="author">Bo</span>${time}</div></article>`],
    ['meta elements without a name or content', `<meta charset="utf-8"><meta property="og:type">${single}`],
    ['nothing', '<p>text</p>'],
  ])('knows no kind for %s', (_name, html) => {
    expect(kindOf(html)).toBeNull();
  });

  it.each([['https://a.test/', 'https://a.test/'], ['https://a.test/', 'https://a.test/en/'],
    ['https://a.test/en', 'https://a.test/']])('knows no kind for the root path (%s to %s)', (url, finalUrl) => {
    expect(pageKind(page(`${published}${single}`, url, finalUrl))).toBeNull();
  });
});

describe('editorial', () => {
  const article = '<script type="application/ld+json">{"@type":"BlogPosting"}</script>';
  const judged = (html: string, url = URL_) => editorial(page(html, url), readJsonLd(parseHtml(html), url));
  const why = (html: string, url = URL_) => judged(html, url)?.why ?? null;

  const ld = (json: string) => `<script type="application/ld+json">${json}</script>`;

  it('says why from the markup or from the structured data', () => {
    expect(why(`${published}${single}`)).toBe('its metadata marks an article, and its one <article> has a date');
    expect(why(`${ogArticle}<article><a rel="author">Ada</a></article>`))
      .toBe('its metadata marks an article, and its one <article> has a byline');
    expect(why(article)).toBe('its structured data has a BlogPosting');
  });

  it('says whether the structured data declares the article', () => {
    expect(judged(article)?.declared).toBe(true);
    expect(judged(`${published}${single}`)?.declared).toBe(false);
  });

  it.each([
    ['the mainEntity of a page', ld('{"@type":"WebPage","mainEntity":{"@type":"NewsArticle"}}')],
    ['a mainEntity by @id', ld('{"@graph":[{"@type":"WebPage","mainEntity":{"@id":"#a"}},{"@id":"#a","@type":"Article"}]}')],
    ['one of a graph', ld('{"@graph":[{"@type":"WebPage"},{"@type":"BlogPosting"}]}')],
    ['one article split over two blocks', `${ld('{"@type":"Article","@id":"#a"}')}${ld('{"@type":"Article","@id":"#a"}')}`],
    ['microdata', '<div itemscope itemtype="https://schema.org/BlogPosting"></div>'],
    ['microdata inside a WebPage', '<body itemscope itemtype="https://schema.org/WebPage"><div itemscope itemtype="https://schema.org/Article"></div></body>'],
    ['an article with cards beside it', `${article}<article></article><article></article>`],
  ])('takes %s as editorial', (_name, html) => {
    expect(why(html)).toContain('its structured data has');
  });

  it.each([
    ['a blog that holds its posts', ld('{"@type":"Blog","blogPost":[{"@type":"BlogPosting"},{"@type":"BlogPosting"}]}')],
    ['a graph of several posts', ld('{"@graph":[{"@type":"BlogPosting"},{"@type":"BlogPosting"}]}')],
    ['an article that another entity only mentions', ld('{"@type":"WebPage","hasPart":{"@type":"Article"}}')],
    ['microdata posts of a blog', '<div itemscope itemtype="https://schema.org/Blog"><div itemscope itemtype="https://schema.org/BlogPosting"></div></div>'],
    ['several microdata posts', '<div itemscope itemtype="https://schema.org/BlogPosting"></div>'.repeat(2)],
    ['several <article> elements in a list', `${published}${ogArticle}<article></article><article></article>`],
    ['one weak sign', published],
    ['a product', '<meta property="og:type" content="product">'],
    ['nothing', '<p>x</p>'],
  ])('is null for %s', (_name, html) => {
    expect(why(html)).toBeNull();
  });

  it('is null for the root path', () => {
    expect(why(article, 'https://a.test/')).toBeNull();
  });
});
