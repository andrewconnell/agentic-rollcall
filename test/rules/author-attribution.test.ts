import { describe, expect, it } from 'vitest';
import { judgePage, SITE } from './context.ts';

const URL_ = `${SITE}post`;
const ld = (json: string) => `<script type="application/ld+json">${json}</script>`;
const article = (more = '') => ld(`{"@context":"https://schema.org","@type":"Article"${more}}`);
const verdict = (html: string) => judgePage('author-attribution', html, {}, { url: URL_ });

describe('author-attribution', () => {
  it.each([
    ['a person', article(',"author":{"@type":"Person","name":"Ada"}')],
    ['an organization', article(',"author":{"@type":"Organization","name":"Acme"}')],
    ['a list of authors', article(',"author":[{"@type":"Person"},{"@type":"Person","name":"Bo"}]')],
    ['a string', article(',"author":"Ada"')],
    ['an address', article(',"author":"https://a.test/ada"')],
    ['an @id on the page', ld('{"@graph":[{"@type":"Article","author":{"@id":"#ada"}},{"@id":"#ada","@type":"Person","name":"Ada"}]}')],
    ['an @id of another page', article(',"author":{"@id":"https://a.test/about#ada"}')],
    ['microdata', `${article()}<span itemprop="author" itemscope><span itemprop="name">Ada</span></span>`],
  ])('passes %s', async (_name, html) => {
    await expect(verdict(html)).resolves.toEqual({ status: 'pass', message: 'the article names its author' });
  });

  it.each([
    ['without a name', article(',"author":{"@type":"Person"}'), 'the author of the article has no name'],
    ['whose entity on the page has no name',
      ld('{"@graph":[{"@type":"Article","author":{"@id":"#ada"}},{"@id":"#ada","@type":"Person"}]}'),
      'the author of the article has no name'],
    ['that is empty', article(',"author":" "'), 'the author of the article has no name'],
  ])('warns about an author %s', async (_name, html, message) => {
    await expect(verdict(html)).resolves.toEqual({ status: 'warn', message });
  });

  it.each([
    ['<meta name="author">', '<meta name="author" content="Ada">'],
    ['<meta property="article:author">', '<meta property="article:author" content="https://a.test/ada">'],
    ['a rel="author" link', '<a rel="nofollow author" href="/ada"></a>'],
    ['a rel="author" link', '<link rel="author" href="/ada">'],
    ['structured data beside the article', ld('{"@type":"WebPage","author":{"name":"Ada"}}')],
  ])('warns when only %s names the author', async (place, html) => {
    await expect(verdict(`${article()}${html}`)).resolves.toEqual({
      status: 'warn', message: `only ${place} names the author, not the article's structured data`,
    });
  });

  it.each([
    article(),
    `${article()}<meta name="author" content=" "><a href="/ada">Ada</a><span itemprop="author"></span><meta content="x"><meta name="author"><p>By the sea</p>`,
    `${article()}<div hidden><a rel="author" href="/ada">Ada</a></div>`,
  ])('fails an article that names no author: %s', async (html) => {
    await expect(verdict(html)).resolves.toEqual({
      status: 'fail', message: 'the page is an article (its structured data has an Article) and names no author',
    });
  });

  it('warns when a broken block may name the author', async () => {
    await expect(verdict(`${article()}${ld('{')}`)).resolves.toEqual({
      status: 'warn', message: 'no author was read; fix structured-data-valid first, as a block is broken',
    });
  });

  it.each([
    ['<p>By Ada Lovelace</p>', 'the line "By Ada Lovelace"'],
    ['<div><span>Von</span> <a href="/a">Ada</a></div>', 'the line "Von Ada"'],
    ['<p>Par : Ada</p>', 'the line "Par : Ada"'],
    ['<p>Door Ada</p>', 'the line "Door Ada"'],
    ['<p><img src="a" alt=""><img src="b">Por Ada</p>', 'the line "Por Ada"'],
    ['<span class="post-author">Ada</span>', 'an element with class="post-author"'],
    ['<div class="entryByline"><img src="a" alt="Ada"></div>', 'an element with class="entryByline"'],
    ['<a rel="author" href="/ada">Ada</a>', 'a rel="author" link'],
    ['<div itemscope itemtype="https://schema.org/Person"><b itemprop="author">Ada</b></div>', null],
  ])('passes the visible byline %s', async (byline, where) => {
    const html = `${article()}<article><h1>T</h1>${byline}<time datetime="2026-01-01">then</time></article>`;
    await expect(verdict(html)).resolves.toEqual({
      status: 'pass', message: where === null ? 'the article names its author' : `the page names its author in ${where}`,
    });
  });

  it('passes a page that only its markup marks, by its byline', async () => {
    const html = '<meta property="og:type" content="article"><article><h1>T</h1><p>By Ada Lovelace</p>'
      + '<time datetime="2026-01-01">then</time></article>';
    await expect(verdict(html)).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    ['a byline in a comment', '<ol class="comment-list"><li><span class="comment-author">Bo</span><p>By Bo</p></li></ol>'],
    ['a comment that is an <article>', '<article><p class="author">Bo</p></article>'],
    ['a comment in microdata', '<div itemprop="comment" itemscope itemtype="https://schema.org/Comment"><b itemprop="author">Bo</b></div>'],
    ['another item of the article', '<div itemscope itemtype="https://schema.org/Product"><b itemprop="author">Bo</b></div>'],
    ['a box of text', `<div class="author-box">${'words '.repeat(80)}</div>`],
    ['a line far from the heading and the date', `${'<i>x</i>'.repeat(30)}<p>By Ada</p>`],
    ['a long line', `<p>By Ada ${'and on '.repeat(30)}</p>`],
    ['a line of many elements', `<p>By Ada ${'<i></i>'.repeat(200)}</p>`],
  ])('does not take %s as the author', async (_name, part) => {
    const item = 'itemscope itemtype="https://schema.org/BlogPosting"';
    const html = `<article ${item}><h1>T</h1><time datetime="2026-01-01">then</time>${part}</article>`;
    await expect(verdict(`${article()}${html}`)).resolves.toHaveProperty('status', 'fail');
  });

  it('reads many nested lines in linear time', async () => {
    const html = `${article()}${'<div class="author"><h1></h1>'.repeat(20_000)}`;
    await expect(verdict(html)).resolves.toHaveProperty('status');
  });

  it('skips a page that is not clearly an article', async () => {
    await expect(verdict('<meta property="article:published_time" content="2026-01-01">')).resolves.toEqual({
      status: 'skip', message: 'the page is not clearly an article',
    });
  });
});
