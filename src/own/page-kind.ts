// What a page is about, by its markup and structured data. A wrong guess fails a
// page for what it never was, so only clear signs count: content systems mark
// static pages as articles in their metadata and by an <article> element.
import { TextNode, type HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { bylineOf, ownElements } from './article.ts';
import { sameUrl } from '../consolidate.ts';
import { cut, elements, isHidden, isUnshown, pageHtml, roleOf, tagOf, wordsOf, type Page } from './check.ts';
import { ARTICLE_TYPES, itemTypes, microdataTypes, rdfaTypes, type JsonLd } from './json-ld.ts';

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
  const siblings = article.parentNode!.childNodes.filter((node) => !(node instanceof TextNode)) as HTMLElement[];
  const at = siblings.indexOf(article);
  return [...siblings.slice(Math.max(0, at - BEFORE), at), article]
    .filter((element) => !isHidden(element)).flatMap((element) => [element, ...ownElements(element)]);
}

const isDated = (element: HTMLElement): boolean =>
  tagOf(element) === 'time' && (element.getAttribute('datetime') ?? '').trim() !== '';

// the meta elements by their property or name, with their content, both in lower case
const metaOf = (found: HTMLElement[]): Map<string, string> => new Map(
  found.filter((element) => tagOf(element) === 'meta').map((element) => [
    (element.getAttribute('property') ?? element.getAttribute('name') ?? '').trim().toLowerCase(),
    (element.getAttribute('content') ?? '').trim().toLowerCase(),
  ]));

export function pageKind(page: Page): PageKind | null {
  if (atRoot(page)) return null;
  const found = elements(pageHtml(page), isHidden);
  const meta = metaOf(found);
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

/** A page that lists entries. `sure` is false when only its address or its og:type says so. */
export interface Listing { why: string; sure: boolean }

// the body classes of WordPress that name an archive of entries, beside `archive`
const ARCHIVES = new Set(['category', 'tag', 'post-type-archive']);
// those of a category page in Magento and in Shopify themes
const CATEGORY_CLASSES = new Set(['catalog-category-view', 'template-collection']);
const LIST_PARTS = new Set(['category', 'categories', 'collections', 'tag', 'tags', 'product-category', 'product-tag']);
const PRODUCT_PARTS = new Set(['product', 'products']);
const CARD_TAGS = new Set(['li', 'article', 'div', 'section']);
const CARD_HEADINGS = new Set(['h2', 'h3', 'h4', 'h5', 'h6']);
const BESIDE = new Set(['nav', 'aside']);
const FRAME = new Set(['header', 'footer']);
// the classes of a sidebar and of what WordPress puts into one
const SIDE_CLASSES = new Set(['widget', 'sidebar']);
const MIN_CARDS = 5;

const bodyClasses = (found: HTMLElement[]): string[] => {
  const body = found.find((element) => tagOf(element) === 'body');
  return body === undefined ? [] : wordsOf(body, 'class');
};

const isSearch = (found: HTMLElement[]): boolean =>
  bodyClasses(found).some((word) => word === 'search' || word === 'search-results');

// the kind of archive that the content system of the page says it is
function classMark(found: HTMLElement[]): string | null {
  const classes = bodyClasses(found);
  const kind = classes.includes('archive') ? classes.find((word) => ARCHIVES.has(word) || word.startsWith('tax-')) : undefined;
  const mark = kind ?? classes.find((word) => CATEGORY_CLASSES.has(word));
  return mark === undefined ? null : `its body has the class ${cut(mark)}`;
}

const partsOf = (address: string): string[] =>
  new URL(address).pathname.split('/').filter((part) => part !== '').map((part) => part.toLowerCase());

// as `/category/news` and `/category/news/page/2` do: the part that says so
function listPart(address: string): string | null {
  const parts = partsOf(address);
  if (parts.at(-2) === 'page' && /^\d+$/.test(parts.at(-1)!)) parts.splice(-2);
  const before = parts.at(-2);
  return before !== undefined && LIST_PARTS.has(before) ? before : null;
}

// Shops give og:type product.group to a product with variants as well as to a
// collection, so it is no mark on what is a product page by its address or data.
function hasGroupType(found: HTMLElement[], address: string, root: HTMLElement, data: JsonLd): boolean {
  if (metaOf(found).get('og:type') !== 'product.group') return false;
  if (partsOf(address).some((part) => PRODUCT_PARTS.has(part))) return false;
  const types = [...data.entities.flatMap((entity) => entity.types), ...microdataTypes(root), ...rdfaTypes(root)];
  return !types.some((type) => type === 'Product' || type === 'ProductGroup');
}

function markOfListing(found: HTMLElement[], address: string, root: HTMLElement, data: JsonLd): Listing | null {
  const archive = classMark(found);
  if (archive !== null) return { why: archive, sure: true };
  const part = listPart(address);
  const inAddress = part === null ? null : `its address has the part /${part}/`;
  if (hasGroupType(found, address, root, data)) {
    const why = 'its markup has the og:type product.group';
    // the two together name a collection
    return part === 'collections' ? { why: `${why} and ${inAddress!}`, sure: true } : { why, sure: false };
  }
  return inAddress === null ? null : { why: inAddress, sure: false };
}

/** True for what stands beside the content, such as a menu or a list of recent posts. */
export const isBeside = (element: HTMLElement): boolean => BESIDE.has(tagOf(element)) || roleOf(element) === 'complementary'
  || wordsOf(element, 'class').some((word) => SIDE_CLASSES.has(word));

// where a link leads when that is another page of the same origin, else ''
function cardAddress(href: string, page: string): string {
  const url = URL.parse(href.trim(), page);
  if (url === null || url.origin !== new URL(page).origin) return '';
  url.hash = '';
  return sameUrl(url.href, page) ? '' : url.href;
}

// what an element holds; an address is null when there is no link for it
interface Held { heading: boolean; byHeading: string | null; first: string | null }

const heldBy = (held: Map<HTMLElement, Held>, element: HTMLElement): Held => {
  const found = held.get(element) ?? { heading: false, byHeading: null, first: null };
  held.set(element, found);
  return found;
};

/**
 * How many cards the largest set has: elements of one name under one parent, each with a heading and
 * a link to another page, which together lead to 5 or more of them. 0 when there is no such set.
 */
function cardsOf(root: HTMLElement, page: string): number {
  const shown = elements(root, isUnshown);
  const main = shown.find((element) => tagOf(element) === 'main' || roleOf(element) === 'main');
  // without a main, the header and footer of the page are not its content
  const scope = main ?? shown.find((element) => tagOf(element) === 'body') ?? root;
  const content = elements(scope, (element) => isUnshown(element) || isBeside(element)
    || main === undefined && FRAME.has(tagOf(element)) && tagOf(element.parentNode!) !== 'article');
  const held = new Map<HTMLElement, Held>();
  const sets = new Map<HTMLElement, Map<string, { cards: number; addresses: Set<string> }>>();
  // from the end: all that an element holds is read before it, and what comes first is written last
  for (let index = content.length - 1; index >= 0; index -= 1) {
    const element = content[index]!;
    const tag = tagOf(element);
    const own = heldBy(held, element);
    if (CARD_HEADINGS.has(tag)) {
      own.heading = true;
      own.byHeading = own.first;
    }
    const href = tag === 'a' ? element.getAttribute('href') : undefined;
    if (href !== undefined) {
      own.first = cardAddress(href, page);
      // a link around the heading
      if (own.heading) own.byHeading ??= own.first;
    }
    const parent = element.parentNode!;
    const address = own.byHeading ?? own.first;
    if (CARD_TAGS.has(tag) && own.heading && address) {
      const named = sets.get(parent) ?? new Map<string, { cards: number; addresses: Set<string> }>();
      sets.set(parent, named);
      const set = named.get(tag) ?? { cards: 0, addresses: new Set<string>() };
      named.set(tag, set);
      set.cards += 1;
      set.addresses.add(address);
    }
    const above = heldBy(held, parent);
    if (own.heading) {
      above.heading = true;
      above.byHeading = own.byHeading;
    }
    if (own.first !== null) above.first = own.first;
  }
  let most = 0;
  for (const named of sets.values()) {
    for (const { cards, addresses } of named.values()) {
      if (addresses.size >= MIN_CARDS) most = Math.max(most, cards);
    }
  }
  return most;
}

/**
 * Why the page lists entries, or null. It takes a mark, of the content system or of the address, and
 * cards that show the list. A page of another kind is none.
 */
export function listing(page: Page, data: JsonLd): Listing | null {
  if (atRoot(page)) return null;
  const root = pageHtml(page);
  const { finalUrl } = page.response;
  const found = elements(root, isHidden);
  // WooCommerce gives the results of a product search the classes of its archive too
  if (isSearch(found)) return null;
  const mark = markOfListing(found, finalUrl, root, data);
  if (mark === null) return null;
  const cards = cardsOf(root, finalUrl);
  if (cards === 0 || pageKind(page) !== null || editorial(page, data) !== null) return null;
  return { why: `${mark.why}, and it shows ${cards} cards`, sure: mark.sure };
}
