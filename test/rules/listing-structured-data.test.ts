import { describe, expect, it } from 'vitest';
import { judgePage, SITE } from './context.ts';
import { BROKEN, ld } from './ld.ts';
import { HOSTILE } from './pages.ts';

const LIST = `${SITE}shop`;
const CATEGORY = `${SITE}category/news`;
const run = (html: string, url = LIST) => judgePage('listing-structured-data', html, {}, { url });

const cards = (count: number, inner = (i: number) => `<h2><a href="/item-${i}">Item ${i}</a></h2>`): string =>
  `<ul>${Array.from({ length: count }, (_, i) => `<li>${inner(i)}</li>`).join('')}</ul>`;
// a listing that its content system marks
const marked = (head = '', body = cards(6), klass = 'archive category') => `${head}<body class="${klass}"><main>${body}</main></body>`;
const items = (count: number) => Array.from({ length: count }, (_, i) => ({ '@type': 'ListItem', position: i + 1 }));
const products = (count: number, type = 'Product') => ld(...Array.from({ length: count }, (_, i) => ({ '@type': type, name: `P${i}` })));
const list = ld({ '@type': 'ItemList', itemListElement: items(3) });
const crumbs = ld({ '@type': 'BreadcrumbList', itemListElement: items(2) });

const WHY = 'the page is a listing (its body has the class category, and it shows 6 cards)';

describe('listing-structured-data', () => {
  it.each([
    [list, 'an ItemList with 3 entries'],
    [ld({ '@type': 'OfferCatalog', itemListElement: { '@type': 'Offer' } }), 'an OfferCatalog with 1 entry'],
    [ld({ '@type': 'WebPage' }, { '@type': 'ItemList', itemListElement: items(2) }), 'an ItemList with 2 entries'],
    [ld({ '@type': 'CollectionPage', mainEntity: { '@type': 'ItemList', itemListElement: items(4) } }),
      'an ItemList with 4 entries'],
    [ld({ '@type': 'ItemList', itemListElement: { '@list': ['a', 'b'] } }), 'an ItemList with 2 entries'],
    [ld({ '@type': 'ItemList', itemListElement: { '@set': ['a'] } }), 'an ItemList with 1 entry'],
    [ld({ '@type': 'ItemList', itemListElement: ['https://a.test/1', null, ''] }), 'an ItemList with 1 entry'],
    [ld({ '@type': 'Blog', blogPost: [{ '@type': 'BlogPosting' }, { '@type': 'BlogPosting' }] }), 'a Blog that names 2 entries'],
    [ld({ '@type': 'Blog', blogPosts: [{ '@id': '#a' }, { '@id': '#b' }] }), 'a Blog that names 2 entries'],
    [ld({ '@type': 'CollectionPage', hasPart: [{ '@id': '#a' }, { '@id': '#b' }] }), 'a CollectionPage that names 2 entries'],
    [ld({ '@type': 'CollectionPage', mainEntity: { '@list': [{ '@id': '#a' }, { '@id': '#b' }] } }),
      'a CollectionPage that names 2 entries'],
    [ld({ '@type': 'ImageGallery', hasPart: [{ '@type': 'ImageObject' }, { '@type': 'ImageObject' }] }),
      'an ImageGallery that names 2 entries'],
    [ld({ '@type': 'ProductCollection', includesObject: [{ '@type': 'TypeAndQuantityNode' }, { '@id': '#b' }] }),
      'a ProductCollection that names 2 entries'],
    ['<ul itemscope itemtype="https://schema.org/ItemList"></ul>', 'the type ItemList in its markup'],
    ['<div typeof="schema:OfferCatalog"></div>', 'the type OfferCatalog in its markup'],
    ['<div itemscope itemtype="https://schema.org/Blog"><article itemprop="blogPost"></article><article itemprop="blogPost"></article></div>',
      'the type Blog in its markup'],
    ['<div typeof="CollectionPage"><a property="schema:hasPart"></a><a property="hasPart"></a></div>',
      'the type CollectionPage in its markup'],
  ])('passes a listing with %s', async (markup, what) => {
    await expect(run(marked(markup))).resolves.toEqual({ status: 'pass', message: `the page has ${what}` });
  });

  it('passes a list on a page that is no listing', async () => {
    await expect(run(`${list}<p>Text</p>`)).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['an ItemList that only counts', ld({ '@type': 'ItemList', numberOfItems: 6 }), 'ItemList'],
    ['an ItemList with an empty list', ld({ '@type': 'ItemList', itemListElement: [] }), 'ItemList'],
    ['an OfferCatalog with an empty @list', ld({ '@type': 'OfferCatalog', itemListElement: { '@list': [] } }), 'OfferCatalog'],
    ['a Blog with 1 post', ld({ '@type': 'Blog', blogPost: [{ '@type': 'BlogPosting' }] }), 'Blog'],
    ['a CollectionPage as Yoast writes it', ld({ '@type': 'CollectionPage', name: 'News' }, { '@type': 'BreadcrumbList', itemListElement: items(2) }), 'CollectionPage'],
    ['a CollectionPage with addresses as text', ld({ '@type': 'CollectionPage', hasPart: ['https://a.test/1', 'https://a.test/2'] }), 'CollectionPage'],
    ['a Blog in microdata, as GeneratePress writes it', '<div itemscope itemtype="https://schema.org/Blog"></div>', 'Blog'],
  ])('warns about %s', async (_name, markup, type) => {
    await expect(run(marked(markup))).resolves.toEqual({ status: 'warn', message: `${WHY}, and its ${type} gives no list of entries` });
    await expect(run(`${markup}<p>x</p>`)).resolves.toHaveProperty('status', 'skip');
  });

  it.each([
    ['Product entities', products(5)],
    ['BlogPosting entities', products(5, 'BlogPosting')],
    ['microdata items', '<div itemscope itemtype="https://schema.org/Product"></div>'.repeat(5)],
    ...['Event', 'Recipe', 'JobPosting', 'Course', 'LocalBusiness', 'VideoObject', 'Offer'].map((type) => [`${type} entities`, products(5, type)]),
    ['events of a @graph beside its page', ld({ '@graph': [{ '@type': 'WebPage' }, ...Array.from({ length: 5 }, () => ({ '@type': ['Event', 'Thing'] }))] })],
    ['events in microdata', `<div itemscope itemtype="https://schema.org/WebPage">${'<div itemscope itemtype="https://schema.org/Event"><i itemscope itemtype="https://schema.org/Place"></i></div>'.repeat(5)}</div>`],
    ['events in RDFa', '<div typeof="schema:Event"></div>'.repeat(5)],
  ])('warns about 5 %s without a list', async (_name, markup) => {
    await expect(run(marked(markup))).resolves
      .toEqual({ status: 'warn', message: `${WHY}, and it marks up 5 entries without a list` });
  });

  it.each([
    ['4 products', products(4)],
    ['4 events', products(4, 'Event')],
    ...['BreadcrumbList', 'WebSite', 'WebPage', 'Organization', 'Person', 'SiteNavigationElement', 'ImageObject', 'SearchAction']
      .map((type) => [`5 of the type ${type}`, products(5, type)]),
    ['5 objects within another', ld({ '@type': 'Organization', event: Array.from({ length: 5 }, () => ({ '@type': 'Event' })) })],
    ['5 items within another', `<div itemscope itemtype="https://schema.org/Person">${'<i itemscope itemtype="https://schema.org/Event"></i>'.repeat(5)}</div>`],
    ['breadcrumbs only', crumbs],
    ['the steps of a how-to', ld({ '@type': 'HowToSection', itemListElement: items(5) })],
    ['nothing', ''],
  ])('fails a listing that a sure mark names with %s', async (_name, markup) => {
    await expect(run(marked(markup))).resolves
      .toEqual({ status: 'fail', message: `${WHY} and has no ItemList or other list of its entries` });
  });

  it('warns where only the address marks the listing', async () => {
    await expect(run(marked(crumbs, cards(6), 'x'), CATEGORY)).resolves.toEqual({
      status: 'warn',
      message: 'the page is a listing (its address has the part /category/, and it shows 6 cards) and has no ItemList or other list of its entries',
    });
  });

  const group = '<meta property="og:type" content="product.group">';
  const product = { '@type': 'Product', name: 'P' };

  // the product pages of a shop, each with related products in cards
  it.each([
    ['no data', ''],
    ['a ProductGroup with variants', ld({ '@type': 'ProductGroup', hasVariant: [product, product, product] })],
    ['a Product with related ones', ld({ ...product, isRelatedTo: [product, product] })],
    ['two Products', products(2)],
  ])('does not fail a page of og:type product.group with %s', async (_name, data) => {
    const html = marked(`${group}${data}`, cards(6), 'page');
    await expect(run(html)).resolves.toHaveProperty('status', data === '' ? 'warn' : 'skip');
    await expect(run(html, `${SITE}products/shoe`)).resolves.toHaveProperty('status', 'skip');
  });

  it('fails a collection that og:type product.group and its address mark', async () => {
    await expect(run(marked(group, cards(6), 'page'), `${SITE}collections/shoes`)).resolves.toHaveProperty('status', 'fail');
  });

  it.each([
    ['a ProductGroup with variants', ld({ '@type': 'ProductGroup', hasVariant: [product, product, product] })],
    ['variants by @id', ld({ '@type': 'ProductGroup', hasVariant: [{ '@id': '#a' }] }, { ...product, '@id': '#a' })],
    ['a Product with related and similar ones', ld({ ...product, isRelatedTo: product, isSimilarTo: product })],
    ['the Product of a page', ld({ '@type': 'WebPage', mainEntity: product })],
    ['the Product of a page by @id', ld({ '@type': 'WebPage', mainEntity: { '@id': '#a' } }, { ...product, '@id': '#a' })],
    ['a microdata Product with variants', '<div itemscope itemtype="https://schema.org/Product">'
      + '<div itemprop="hasVariant" itemscope itemtype="https://schema.org/Product"></div></div>'
      + '<div itemprop="isRelatedTo" itemscope itemtype="https://schema.org/Product"></div>'],
  ])('warns a marked listing whose data is about one product: %s', async (_name, data) => {
    await expect(run(marked(data))).resolves
      .toEqual({ status: 'warn', message: `${WHY}, but its structured data describes one product` });
  });

  it('does not take 2 products, or one that another entity only mentions, for the page', async () => {
    await expect(run(marked(products(2)))).resolves.toHaveProperty('status', 'fail');
    await expect(run(marked(ld({ '@type': 'WebPage', about: product })))).resolves.toHaveProperty('status', 'fail');
    await expect(run(marked(ld({ '@type': 'WebPage', mainEntity: { '@type': 'Thing' } })))).resolves
      .toHaveProperty('status', 'fail');
  });

  const nav = { '@type': 'SiteNavigationElement', name: 'Home' };

  it.each([
    ['nodes', ld({ '@type': 'ItemList', itemListElement: [nav, nav] })],
    ['the items of list entries', ld({ '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', item: nav }] })],
    ['references', ld({ '@type': 'ItemList', itemListElement: [{ '@id': '#n' }] }, { ...nav, '@id': '#n' })],
  ])('takes an ItemList of navigation %s for no list', async (_name, data) => {
    await expect(run(marked(data))).resolves
      .toEqual({ status: 'warn', message: `${WHY}, and its ItemList gives no list of entries` });
  });

  it('counts the other entries of an ItemList with navigation', async () => {
    await expect(run(marked(ld({ '@type': 'ItemList', itemListElement: [nav, 'https://a.test/1'] })))).resolves
      .toHaveProperty('message', 'the page has an ItemList with 1 entry');
  });

  it('warns in place of fail beside a broken block', async () => {
    await expect(run(marked(BROKEN))).resolves.toEqual({
      status: 'warn',
      message: `${WHY} and no list was read; fix structured-data-valid first, as a block is broken`,
    });
  });

  it.each([
    ['a post at /category/news/my-post', marked('', `<article><h1>A</h1></article>${cards(6)}`, 'single single-post'),
      `${CATEGORY}/my-post`],
    ['a landing page with 6 feature boxes', marked('', cards(6, (i) => `<h3>Feature ${i}</h3><a href="/f-${i}">More</a>`), 'page'),
      `${SITE}features`],
    ['an article with a "read next" grid', marked(ld({ '@type': 'BlogPosting' }), cards(6), 'x'), CATEGORY],
    ['a home page with recent posts', marked(), SITE],
    ['a documentation index', marked('', cards(6), 'x'), `${SITE}docs`],
    ['a search results page', marked('', cards(6), 'search search-results archive post-type-archive'), `${SITE}?s=a`],
  ])('does not judge %s', async (_name, html, url) => {
    await expect(run(html, url)).resolves.toEqual({
      status: 'skip', message: 'the page is not clearly a listing and has no list with entries',
    });
  });

  it('judges a hostile page of 4 MB at once', async () => {
    const started = Date.now();
    await run(HOSTILE);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
