// What a page is about, by its markup. A wrong guess fails a page for what it
// never was, so only clear signs count: content systems mark static pages as
// articles by `og:type` and by an <article> element.
import type { HTMLElement } from 'node-html-parser';
import { elements, isHidden, pageHtml, tagOf, type Page } from './check.ts';
import { ARTICLE_TYPES, type JsonLd } from './json-ld.ts';

export type PageKind = { kind: 'article' | 'product'; why: string };

const PRODUCT_OG = new Set(['product', 'product.item', 'og:product']);

const atRoot = ({ url, response }: Page): boolean =>
  [url, response.finalUrl].some((each) => new URL(each).pathname === '/');

// an element with a heading and a date of its own
function datedAndTitled(article: HTMLElement): boolean {
  const under = elements(article, isHidden);
  return under.some((element) => tagOf(element) === 'h1')
    && under.some((element) => tagOf(element) === 'time' && (element.getAttribute('datetime') ?? '').trim() !== '');
}

export function pageKind(page: Page): PageKind | null {
  if (atRoot(page)) return null;
  const found = elements(pageHtml(page), isHidden);
  const meta = new Map(found.filter((element) => tagOf(element) === 'meta').map((element) => [
    (element.getAttribute('property') ?? element.getAttribute('name') ?? '').trim().toLowerCase(),
    (element.getAttribute('content') ?? '').trim().toLowerCase(),
  ]));
  if (PRODUCT_OG.has(meta.get('og:type') ?? '') || meta.has('product:price:amount')) {
    return { kind: 'product', why: 'its markup names a product' };
  }
  if (meta.get('article:published_time')) return { kind: 'article', why: 'it has article:published_time' };
  const [article, second] = found.filter((element) => tagOf(element) === 'article');
  return article !== undefined && second === undefined && datedAndTitled(article)
    ? { kind: 'article', why: 'its one <article> has a heading and a date' }
    : null;
}

/** Why the page is editorial, or null when it is not. */
export function editorial(page: Page, data: JsonLd): string | null {
  if (atRoot(page)) return null;
  const kind = pageKind(page);
  if (kind?.kind === 'article') return kind.why;
  const type = data.entities.flatMap(({ types }) => types).find((each) => ARTICLE_TYPES.has(each));
  return type === undefined ? null : `its structured data has a ${type}`;
}
