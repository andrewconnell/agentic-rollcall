// Who wrote an article: its structured data or a byline that a reader sees. A
// name that only the rest of the page gives is a warning.
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { bylineOf, ownElements } from '../own/article.ts';
import { oneLine, pageHtml, tagOf, type Check } from '../own/check.ts';
import { ARTICLE_TYPES, microdataValue, nameOf, readJsonLd, type Entity, type JsonLd } from '../own/json-ld.ts';
import { editorial } from '../own/page-kind.ts';

const isArticle = ({ types }: Entity): boolean => types.some((type) => ARTICLE_TYPES.has(type));

// a name, an address, or an entity that the page leaves to another one
function namesAuthor(author: unknown, data: JsonLd, defined: ReadonlySet<unknown>): boolean {
  return [author].flat().some((each) => nameOf(each, data) !== null
    || isObject(each) && typeof each['@id'] === 'string' && !('name' in each) && !defined.has(each['@id']));
}

const attribute = (element: HTMLElement, name: string): string =>
  oneLine(element.getAttribute(name) ?? '').toLowerCase();

// how the page names an author beside its structured data, or null
function elsewhere(root: HTMLElement): string | null {
  for (const element of ownElements(root)) {
    const tag = tagOf(element);
    if (tag === 'meta' && oneLine(element.getAttribute('content') ?? '') !== '') {
      if (attribute(element, 'name') === 'author') return '<meta name="author">';
      if (attribute(element, 'property') === 'article:author') return '<meta property="article:author">';
    }
    if ((tag === 'a' || tag === 'link') && attribute(element, 'rel').split(' ').includes('author')) {
      return 'a rel="author" link';
    }
  }
  return null;
}

export const authorAttribution: Check = {
  rule: 'author-attribution',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const data = readJsonLd(root, page.response.finalUrl);
    const why = editorial(page, data);
    if (why === null) return { status: 'skip', message: 'the page is not clearly an article' };
    const defined = new Set<unknown>(data.entities.map(({ id }) => id));
    const named = ({ properties }: Entity): boolean => namesAuthor(properties['author'], data, defined);
    const articles = data.entities.filter(isArticle);
    const own = ownElements(root);
    if (articles.some(named) || microdataValue(root, 'author', own) !== null) {
      return { status: 'pass', message: 'the article names its author' };
    }
    const byline = bylineOf(own);
    if (byline !== null) return { status: 'pass', message: `the page names its author in ${byline}` };
    if (articles.some(({ properties }) => 'author' in properties)) {
      return { status: 'warn', message: 'the author of the article has no name' };
    }
    const place = data.entities.some((entity) => entity.top && named(entity))
      ? 'structured data beside the article' : elsewhere(root);
    if (place !== null) {
      return { status: 'warn', message: `only ${place} names the author, not the article's structured data` };
    }
    // the broken block may name the author
    return data.broken.length > 0
      ? { status: 'warn', message: 'no author was read; fix structured-data-valid first, as a block is broken' }
      : { status: 'fail', message: `the page is an article (${why}) and names no author` };
  },
};
