import { describe, expect, it } from 'vitest';
import { parseHtml, type Page } from '../../src/own/check.ts';
import { readJsonLd } from '../../src/own/json-ld.ts';
import { editorial, listing, pageKind } from '../../src/own/page-kind.ts';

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

describe('listing', () => {
  const LIST = 'https://a.test/shop';
  const card = (i: number, inner = `<h2><a href="/item-${i}">Item ${i}</a></h2>`, tag = 'li') => `<${tag}>${inner}</${tag}>`;
  const cards = (count: number, make: (i: number) => string = card): string =>
    Array.from({ length: count }, (_, i) => make(i)).join('');
  const marked = (body: string, klass = 'archive category') => `<body class="${klass}"><main><ul>${body}</ul></main></body>`;
  const found = (html: string, url = LIST, finalUrl = url) =>
    listing(page(html, url, finalUrl), readJsonLd(parseHtml(html), finalUrl));

  it.each([
    ['the class category', marked(cards(12)), 'its body has the class category, and it shows 12 cards'],
    ['the class tag', marked(cards(5), 'archive tag'), 'its body has the class tag, and it shows 5 cards'],
    ['the class post-type-archive', marked(cards(5), 'archive post-type-archive'),
      'its body has the class post-type-archive, and it shows 5 cards'],
    ['a tax- class', marked(cards(5), 'archive tax-product_cat'), 'its body has the class tax-product_cat, and it shows 5 cards'],
    ['a Magento class', marked(cards(5), 'catalog-category-view'),
      'its body has the class catalog-category-view, and it shows 5 cards'],
    ['a Shopify class', marked(cards(5), 'template-collection'),
      'its body has the class template-collection, and it shows 5 cards'],
  ])('is sure of a listing by %s', (_name, html, why) => {
    expect(found(html)).toEqual({ why, sure: true });
  });

  it.each([
    ['its body has the class category', marked(cards(4))],
    ['another theme mark', marked(cards(4), 'template-collection')],
    ['the og:type', `<meta property="og:type" content="product.group">${marked(cards(4), 'page')}`],
  ])('is null for 4 cards where %s', (_name, html) => {
    expect(found(html)).toBeNull();
  });

  it.each(['', 'page', 'archive', 'archive author', 'archive date', 'category tag', 'single-product'])(
    'is null for 5 cards with the body class %s', (klass) => {
      expect(found(marked(cards(5), klass))).toBeNull();
    });

  it.each([
    'https://a.test/category/news', 'https://a.test/categories/news/', 'https://a.test/collections/shoes',
    'https://a.test/Tag/x', 'https://a.test/tags/x', 'https://a.test/product-category/x', 'https://a.test/product-tag/x',
    'https://a.test/en/category/news/page/2', 'https://a.test/category/news?sort=a',
  ])('takes the address %s as a likely mark', (url) => {
    expect(found(marked(cards(5), 'x'), url)).toMatchObject({ sure: false });
  });

  it('names the part of the address', () => {
    expect(found(marked(cards(5), 'x'), 'https://a.test/category/news/page/2'))
      .toEqual({ why: 'its address has the part /category/, and it shows 5 cards', sure: false });
  });

  it.each([
    'https://a.test/category', 'https://a.test/category/news/my-post', 'https://a.test/collections/shoes/products/x',
    'https://a.test/category/page/2', 'https://a.test/blog/page/2', 'https://a.test/news',
  ])('is null for %s without a mark', (url) => {
    expect(found(marked(cards(6), 'x'), url)).toBeNull();
  });

  const group = '<meta property="og:type" content=" Product.Group ">';
  const BY_GROUP = 'its markup has the og:type product.group';

  it.each([LIST, 'https://a.test/category/shoes'])('takes og:type product.group alone as a likely mark at %s', (url) => {
    expect(found(`${group}${marked(cards(5), 'page')}`, url)).toEqual({ why: `${BY_GROUP}, and it shows 5 cards`, sure: false });
  });

  it('is sure with og:type product.group and a /collections/ address', () => {
    expect(found(`${group}${marked(cards(5), 'page')}`, 'https://a.test/collections/shoes')).toEqual({
      why: `${BY_GROUP} and its address has the part /collections/, and it shows 5 cards`, sure: true,
    });
  });

  it.each([
    ['a /products/ part', '', 'https://a.test/products/shoe'],
    ['a /product/ part', '', 'https://a.test/en/Product/shoe'],
    ['a Product', '<script type="application/ld+json">{"@type":"Product"}</script>', LIST],
    ['a ProductGroup', '<script type="application/ld+json">{"@type":"ProductGroup"}</script>', LIST],
    ['a microdata Product', '<div itemscope itemtype="https://schema.org/Product"></div>', LIST],
    ['an RDFa Product', '<div typeof="schema:Product"></div>', LIST],
  ])('takes og:type product.group for no mark beside %s', (_name, head, url) => {
    expect(found(`${group}${head}${marked(cards(6), 'page')}`, url)).toBeNull();
  });

  it('keeps the sure mark of the body class beside product data', () => {
    const data = '<script type="application/ld+json">{"@type":"Product"}</script>';
    expect(found(`${group}${data}${marked(cards(6), 'template-collection')}`)?.sure).toBe(true);
  });

  it.each(['<div class="widget widget_recent_entries">', '<div class="shop sidebar">', '<div role="complementary">'])(
    'is null for cards in %s', (open_) => {
      expect(found(marked(`${open_}<ul>${cards(6)}</ul></div>`))).toBeNull();
    });

  it('takes the final address for the mark', () => {
    expect(found(marked(cards(5), 'x'), 'https://a.test/x', 'https://a.test/category/news')).not.toBeNull();
  });

  it.each([
    ['one address for all cards', () => '<h2><a href="/same">A</a></h2>'],
    ['links to another origin', (i: number) => `<h2><a href="https://b.test/${i}">A</a></h2>`],
    ['links to the page itself', (i: number) => `<h2><a href="#part-${i}">A</a></h2>`],
    ['links that are no web address', (i: number) => `<h2><a href="mailto:a${i}@a.test">A</a></h2>`],
    ['links that do not parse', () => '<h2><a href="http://[">A</a></h2>'],
    ['cards without a heading', (i: number) => `<a href="/item-${i}">A</a>`],
    ['cards headed by an h1', (i: number) => `<h1><a href="/item-${i}">A</a></h1>`],
    ['cards without a link', () => '<h2>A</h2><a>no address</a>'],
  ])('is null for cards with %s', (_name, inner) => {
    expect(found(marked(cards(6, (i) => card(i, inner(i)))))).toBeNull();
  });

  it('wants 5 different addresses, not 5 cards with fewer', () => {
    expect(found(marked(cards(8, (i) => card(i, `<h2><a href="/item-${i % 4}">A</a></h2>`))))).toBeNull();
  });

  it('wants the cards under one parent, and of one name', () => {
    const split = `<ul>${cards(3)}</ul><ul>${cards(3, (i) => card(i + 3))}</ul>`;
    expect(found(`<body class="template-collection"><main>${split}</main></body>`)).toBeNull();
    const mixed = `${cards(3, (i) => card(i, undefined, 'div'))}${cards(3, (i) => card(i + 3, undefined, 'section'))}`;
    expect(found(`<body class="template-collection"><main>${mixed}</main></body>`)).toBeNull();
    const spans = cards(6, (i) => card(i, undefined, 'span'));
    expect(found(`<body class="template-collection"><main>${spans}</main></body>`)).toBeNull();
  });

  it.each([
    ['titles in <article><header><h2>', (i: number) => `<article><header><h2><a href="/p-${i}">P</a></h2></header></article>`],
    ['cards wrapped in one <a>', (i: number) => `<li><a href="/p-${i}"><img alt=""><h3>P</h3></a></li>`],
    ['cards whose wrapping <a> is a child', (i: number) => `<div><a href="/p-${i}"><div><h3>P</h3></div></a></div>`],
    ['a category link first', (i: number) => `<article><a href="/cat">Cat</a><h2><a href="/p-${i}">P</a></h2></article>`],
    ['a link only after the heading', (i: number) => `<section><h2>P</h2><p><a href="/p-${i}">More</a></p></section>`],
    ['the first heading’s link before a later heading’s',
      (i: number) => `<div><h3><a href="/p-${i}">P</a></h3><h4><a href="/same">S</a></h4></div>`],
  ])('counts %s', (_name, inner) => {
    expect(found(`<body class="template-collection"><main>${cards(5, inner)}</main></body>`)?.why).toContain('5 cards');
  });

  it('counts the largest of several groups', () => {
    const html = `<ul>${cards(5)}</ul><ol>${cards(7, (i) => card(i + 10))}</ol><ul>${cards(6, (i) => card(i + 30))}</ul>`;
    expect(found(`<body class="template-collection">${html}</body>`)?.why).toContain('7 cards');
  });

  const list = `<ul>${cards(6)}</ul>`;

  it.each([
    ['a <nav>', `<nav>${list}</nav>`],
    ['an <aside>', `<aside>${list}</aside>`],
    ['the header of the site', `<header>${list}</header>`],
    ['the footer of the site', `<footer>${list}</footer>`],
    ['what is hidden', `<div hidden>${list}</div>`],
    ['what is not displayed', `<div style="display: none">${list}</div>`],
    ['a template', `<template>${list}</template>`],
    ['cards that are hidden themselves', `<ul>${cards(6, (i) => `<li hidden><h2><a href="/i-${i}">A</a></h2></li>`)}</ul>`],
    ['what stands outside <main>', `<main><p>x</p></main>${list}`],
    ['what stands outside role="main"', `<div role="main"><p>x</p></div>${list}`],
    ['a <nav> in <main>', `<main><nav>${list}</nav></main>`],
  ])('is null for cards in %s', (_name, html) => {
    expect(found(`<body class="template-collection">${html}</body>`)).toBeNull();
  });

  it.each([
    ['the header of an article', `<article><header>${list}</header></article>`],
    ['a header inside <main>', `<main><header>${list}</header></main>`],
    ['role="main"', `<div role="main">${list}</div>`],
    ['a <main> after a hidden one', `<main hidden></main><main>${list}</main>`],
    ['a page without a body tag', list],
  ])('counts cards in %s', (_name, html) => {
    expect(found(`${html}`, 'https://a.test/category/x')).not.toBeNull();
  });

  it('is null for a post in a category with related cards', () => {
    const post = `<article><h1>A post</h1></article><section>${cards(6, (i) => card(i, undefined, 'div'))}</section>`;
    expect(found(`<body class="single single-post"><main>${post}</main></body>`, 'https://a.test/category/news/my-post'))
      .toBeNull();
  });

  it.each([
    ['a product', '<meta property="og:type" content="product">'],
    ['one article by its structured data', '<script type="application/ld+json">{"@type":"BlogPosting"}</script>'],
  ])('is null for %s', (_name, head) => {
    expect(found(`${head}${marked(cards(6))}`)).toBeNull();
  });

  it.each([['https://a.test/', 'https://a.test/'], ['https://a.test/x', 'https://a.test/']])(
    'is null for the root path (%s to %s)', (url, finalUrl) => {
      expect(found(marked(cards(6)), url, finalUrl)).toBeNull();
    });

  it.each(['search search-results archive post-type-archive', 'archive category search', 'search-results template-collection'])(
    'is null for a search results page (%s)', (klass) => {
      expect(found(marked(cards(6), klass))).toBeNull();
    });

  it('takes a long time for neither a deep nor a wide page', () => {
    const deep = `<body class="template-collection">${'<div>'.repeat(100_000)}<h2><a href="/x">x</a></h2></body>`;
    const wide = marked(cards(100_000), 'template-collection');
    const pages = [deep, wide].map((html) => ({ html: page(html, LIST), data: readJsonLd(parseHtml(''), LIST) }));
    const start = performance.now();
    expect(listing(pages[0]!.html, pages[0]!.data)).toBeNull();
    expect(listing(pages[1]!.html, pages[1]!.data)?.why).toContain('100000 cards');
    expect(performance.now() - start).toBeLessThan(5000);
  }, 60_000);
});
