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
    ['a rel="author" link', '<a rel="nofollow author" href="/ada">Ada</a>'],
    ['a rel="author" link', '<link rel="author" href="/ada">'],
    ['structured data beside the article', ld('{"@type":"WebPage","author":{"name":"Ada"}}')],
  ])('warns when only %s names the author', async (place, html) => {
    await expect(verdict(`${article()}${html}`)).resolves.toEqual({
      status: 'warn', message: `only ${place} names the author, not the article's structured data`,
    });
  });

  it.each([
    article(),
    `${article()}<meta name="author" content=" "><a href="/ada">Ada</a><span itemprop="author"></span><meta content="x"><meta name="author">`,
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

  it('skips a page that is not clearly an article', async () => {
    await expect(verdict('<meta property="article:published_time" content="2026-01-01">')).resolves.toEqual({
      status: 'skip', message: 'the page is not clearly an article',
    });
  });
});
