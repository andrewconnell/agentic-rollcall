// What a page is about, by its markup and structured data. A wrong guess fails a
// page for what it never was, so only clear signs count: content systems mark
// static pages as articles in their metadata and by an <article> element.
import { TextNode, type HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { bylineOf, ownElements } from './article.ts';
import { elements, isHidden, pageHtml, tagOf, type Page } from './check.ts';
import { ARTICLE_TYPES, itemTypes, type JsonLd } from './json-ld.ts';

export type PageKind = { kind: 'article' | 'product'; why: string };

const PRODUCT_OG = new Set(['product', 'product.item', 'og:product']);

const atRoot = ({ url, response }: Page): boolean =>
  [url, response.finalUrl].some((each) => new URL(each).pathname === '/');

const BEFORE = 2;          // elements before the <article> that can hold its date or byline

// the one <article> that is in no other, or null for none or several
function oneArticle(found: HTMLElement[]): HTMLElement | null {
  const nested = new Set<HTMLElement>();
  const outermost: HTMLElement[] = [];
  for (const element of found) {
    if (tagOf(element) !== 'article' || nested.has(element)) continue;
    outermost.push(element);
    for (const under of elements(element)) nested.add(under);
  }
  return outermost.length === 1 ? outermost[0]! : null;
}

// the article and what stands just before it, as a theme can put its header there
function around(article: HTMLElement): HTMLElement[] {
  const siblings = article.parentNode.childNodes.filter((node) => !(node instanceof TextNode)) as HTMLElement[];
  const at = siblings.indexOf(article);
  return [...siblings.slice(Math.max(0, at - BEFORE), at), article]
    .filter((element) => !isHidden(element)).flatMap((element) => [element, ...ownElements(element)]);
}

const isDated = (element: HTMLElement): boolean =>
  tagOf(element) === 'time' && (element.getAttribute('datetime') ?? '').trim() !== '';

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
  // A content system also marks static pages: its metadata counts only beside
  // an article that has a date or names who wrote it.
  if (!meta.get('article:published_time') && meta.get('og:type') !== 'article') return null;
  const article = oneArticle(found);
  if (article === null) return null;
  const near = around(article);
  const what = near.some(isDated) ? 'a date' : bylineOf(near)?.sure ? 'a byline' : null;
  return what === null
    ? null : { kind: 'article', why: `its metadata marks an article, and its one <article> has ${what}` };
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

/** `declared` says that the structured data has the article. Without it the page only looks like one. */
export interface Editorial { why: string; declared: boolean }

/**
 * Why the page is one article, or null when it is not clearly one: its
 * structured data has one as the main entity, or `pageKind` reads one in its
 * markup. That markup can also mark a static page, so it never makes a check fail.
 */
export function editorial(page: Page, data: JsonLd): Editorial | null {
  if (atRoot(page)) return null;
  const found = [inJsonLd(data), inMicrodata(pageHtml(page))];
  if (found.some(({ main }) => main.length > 1)) return null;
  const type = found.flatMap(({ main }) => main)[0];
  if (type !== undefined) {
    return { why: `its structured data has ${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type}`, declared: true };
  }
  if (found.some(({ all }) => all > 1)) return null;
  const kind = pageKind(page);
  return kind?.kind === 'article' ? { why: kind.why, declared: false } : null;
}
