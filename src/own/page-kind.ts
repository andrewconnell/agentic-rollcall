// What a page is about, by its markup and structured data. A wrong guess fails a
// page for what it never was, so only clear signs count: content systems mark
// static pages as articles by `og:type` and by an <article> element.
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { elements, isHidden, pageHtml, tagOf, type Page } from './check.ts';
import { ARTICLE_TYPES, itemTypes, type JsonLd } from './json-ld.ts';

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
  // Signs that a content system also puts on static pages: one alone says nothing,
  // and `og:type` with the wrapper is what an About page of WordPress has.
  const [article, second] = found.filter((element) => tagOf(element) === 'article');
  if (second !== undefined) return null;                // a list of articles
  const published = Boolean(meta.get('article:published_time'));
  if (published && meta.get('og:type') === 'article') {
    return { kind: 'article', why: 'it has og:type article and article:published_time' };
  }
  if (article === undefined) return null;
  if (published) return { kind: 'article', why: 'it has article:published_time and one <article>' };
  return datedAndTitled(article) ? { kind: 'article', why: 'its one <article> has a heading and a date' } : null;
}

interface Articles { main: string[]; all: number }   // the types of the main ones, and how many there are

const articleType = (types: unknown[]): string | undefined =>
  types.find((type): type is string => typeof type === 'string' && ARTICLE_TYPES.has(type));

// An article of JSON-LD is the page's main one when it is at the top of its
// block, or an entity names it or its page as the main one.
function inJsonLd({ entities }: JsonLd): Articles {
  const byId = new Map(entities.flatMap((entity) => (entity.id === null ? [] : [[entity.id, entity] as const])));
  const main = new Map<unknown, string>();
  for (const entity of entities) {
    const type = articleType(entity.types);
    if (type !== undefined && (entity.top || 'mainEntityOfPage' in entity.properties)) main.set(entity, type);
    if (!entity.top) continue;
    for (const value of [entity.properties['mainEntity']].flat()) {
      if (!isObject(value)) continue;
      const named = byId.get(value['@id'] as string);
      const under = articleType(named?.types ?? [value['@type']].flat());
      if (under !== undefined) main.set(named ?? value, under);
    }
  }
  return { main: [...main.values()], all: entities.filter(({ types }) => articleType(types) !== undefined).length };
}

// In microdata the main ones are those in no other item; an item that is the
// page itself does not count.
function inMicrodata(root: HTMLElement): Articles {
  const found: Articles = { main: [], all: 0 };
  const nested = new Set<HTMLElement>();
  for (const element of elements(root, isHidden)) {
    const types = itemTypes(element);
    if (types.length === 0) continue;
    const type = articleType(types);
    if (type !== undefined) found.all += 1;
    if (nested.has(element) || types.every((each) => each.endsWith('Page'))) continue;
    if (type !== undefined) found.main.push(type);
    // only outermost items are walked, so each element is walked once
    for (const under of elements(element)) nested.add(under);
  }
  return found;
}

/**
 * Why the page is clearly one article, or null when it is not: one weak sign is
 * not enough, and a list of articles is none.
 */
export function editorial(page: Page, data: JsonLd): string | null {
  if (atRoot(page)) return null;
  const found = [inJsonLd(data), inMicrodata(pageHtml(page))];
  if (found.some(({ main }) => main.length > 1)) return null;
  const type = found.flatMap(({ main }) => main)[0];
  if (type !== undefined) return `its structured data has ${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type}`;
  if (found.some(({ all }) => all > 1)) return null;
  const kind = pageKind(page);
  return kind?.kind === 'article' ? kind.why : null;
}
