// The entries of a listing as data. A list is taken in any form that names its
// entries. Recognizing a listing rests on guesses, so only a page that its
// content system marks as one can fail.
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { elements, pageHtml, wordsOf, type Check, type Finding } from '../own/check.ts';
import {
  ARTICLE_TYPES, itemTypes, microdataTypes, PRODUCT_TYPES, rdfaTypes, readJsonLd, typeName, type Entity, type JsonLd,
} from '../own/json-ld.ts';
import { listing } from '../own/page-kind.ts';

// a list by itself. BreadcrumbList and the steps of a how-to are none here:
// nearly every category page has breadcrumbs, which list not one entry of it
const LISTS = new Set(['ItemList', 'OfferCatalog']);
// what can be a list by naming its entries
const COLLECTIONS = new Set([
  'CollectionPage', 'MediaGallery', 'ImageGallery', 'VideoGallery', 'Blog', 'Collection', 'ProductCollection',
]);
const PARTS = ['hasPart', 'blogPost', 'blogPosts', 'mainEntity', 'itemListElement', 'includesObject'];
// in microdata and RDFa: `itemListElement` also lists breadcrumbs, and is not counted
const PART_NAMES = new Set(['hasPart', 'blogPost', 'blogPosts', 'mainEntity', 'includesObject']);
const OFFERS = new Set(['Offer', 'AggregateOffer']);
const ONE_PRODUCT = new Set(['Product', 'ProductGroup']);
// what names products that are not the one the page is about
const OTHERS = ['hasVariant', 'isRelatedTo', 'isSimilarTo'];
const MANY = 5;                  // entries marked up one by one
const FEW = 2;                   // entries that a collection names

const some = (count: number): string => `${count} ${count === 1 ? 'entry' : 'entries'}`;
const a = (type: string): string => `${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type}`;

// what a property holds, each value of a list and of a JSON-LD @list by itself
const valuesOf = (value: unknown): unknown[] => [value].flat().flatMap((each) =>
  (isObject(each) && ('@list' in each || '@set' in each) ? [each['@list'] ?? each['@set']].flat() : [each]));

type ById = ReadonlyMap<unknown, Entity>;

const byId = ({ entities }: JsonLd): ById =>
  new Map(entities.flatMap((entity) => (entity.id === null ? [] : [[entity.id, entity] as const])));

// a link of a menu, as itself or as the item of a list entry
function isNavigation(value: unknown, ids: ById): boolean {
  return [value, isObject(value) ? value['item'] : undefined].filter(isObject).some((node) =>
    [...[node['@type']].flat(), ...ids.get(node['@id'])?.types ?? []]
      .some((type) => typeof type === 'string' && typeName(type) === 'SiteNavigationElement'));
}

const entriesOf = ({ properties }: Entity, ids: ById): number => valuesOf(properties['itemListElement'])
  .filter((each) => each !== undefined && each !== null && each !== '' && !isNavigation(each, ids)).length;

const partsOf = ({ properties }: Entity): number =>
  PARTS.reduce((sum, name) => sum + valuesOf(properties[name]).filter(isObject).length, 0);

const typeIn = (types: Iterable<string>, of: ReadonlySet<string>): string | undefined =>
  [...types].find((type) => of.has(type));

// how the page gives a list with entries, or null
function listOf(root: HTMLElement, data: JsonLd): string | null {
  const ids = byId(data);
  for (const entity of data.entities) {
    const type = typeIn(entity.types, LISTS);
    const count = type === undefined ? 0 : entriesOf(entity, ids);
    if (count > 0) return `${a(type!)} with ${some(count)}`;
  }
  for (const entity of data.entities) {
    const type = typeIn(entity.types, COLLECTIONS);
    const count = type === undefined ? 0 : partsOf(entity);
    if (count >= FEW) return `${a(type!)} that names ${some(count)}`;
  }
  const written = new Set([...microdataTypes(root), ...rdfaTypes(root)]);
  const named = elements(root).filter((element) => ['itemprop', 'property']
    .some((attribute) => wordsOf(element, attribute).some((word) => PART_NAMES.has(typeName(word))))).length;
  const type = typeIn(written, LISTS) ?? (named >= FEW ? typeIn(written, COLLECTIONS) : undefined);
  return type === undefined ? null : `the type ${type} in its markup`;
}

// the type of what is marked up as a list and names too few entries, if anything is
const emptyList = (root: HTMLElement, data: JsonLd): string | undefined => typeIn(
  [...data.entities.flatMap(({ types }) => types), ...microdataTypes(root), ...rdfaTypes(root)],
  new Set([...LISTS, ...COLLECTIONS]));

const isEntry = (type: string): boolean => (ARTICLE_TYPES.has(type) || PRODUCT_TYPES.has(type)) && !OFFERS.has(type);

// what describes the page, its site or a part of either, and is no entry of a list
const FURNITURE = new Set([
  'BreadcrumbList', 'WebSite', 'WebPage', 'Organization', 'Person', 'SiteNavigationElement', 'ImageObject', 'SearchAction',
]);
const PAGE = /(?:Page|^WebSite)$/;

// the types of the items of microdata and RDFa that are in no other, but for one that is the page or the site itself
function outermost(root: HTMLElement): string[][] {
  const under = new Set<HTMLElement>();
  const found: string[][] = [];
  for (const element of elements(root)) {
    const types = [...itemTypes(element), ...wordsOf(element, 'typeof').map(typeName)];
    if (types.length === 0 || under.has(element) || types.every((type) => PAGE.test(type))) continue;
    found.push(types);
    // only outermost items are walked, so each element is walked once
    for (const each of elements(element)) under.add(each);
  }
  return found;
}

// how many top-level objects there are of the type that most of them have
function mostOfOneType(objects: string[][]): number {
  const counts = new Map<string, number>();
  for (const type of objects.flatMap((types) => [...new Set(types)])) {
    if (!FURNITURE.has(type)) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return Math.max(0, ...counts.values());
}

// how many entries are marked up one by one
function markedUp(root: HTMLElement, data: JsonLd): number {
  return Math.max(
    ...[data.entities.map(({ types }) => types), elements(root).map(itemTypes)]
      .map((items) => items.filter((types) => types.some(isEntry)).length),
    mostOfOneType(data.entities.filter(({ top }) => top).map(({ types }) => types)),
    mostOfOneType(outermost(root)),
  );
}

const isOneProduct = (types: unknown[]): boolean =>
  types.some((type) => typeof type === 'string' && ONE_PRODUCT.has(typeName(type)));

// the products of JSON-LD that are at the top or the main entity of what is, and no variant of or relative to another
function mainInJsonLd(data: JsonLd): number {
  const ids = byId(data);
  const others = new Set(data.entities.flatMap(({ properties }) =>
    OTHERS.flatMap((name) => valuesOf(properties[name]).filter(isObject).map((node) => node['@id']))));
  const main = new Set<unknown>();
  for (const entity of data.entities.filter(({ top }) => top)) {
    if (isOneProduct(entity.types) && !(entity.id !== null && others.has(entity.id))) main.add(entity);
    for (const value of valuesOf(entity.properties['mainEntity']).filter(isObject)) {
      const named = ids.get(value['@id']);
      if (isOneProduct(named?.types ?? [value['@type']].flat())) main.add(named ?? value);
    }
  }
  return main.size;
}

// those of microdata that are in no other product, and no variant of or relative to one
function mainInMicrodata(root: HTMLElement): number {
  const under = new Set<HTMLElement>();
  let main = 0;
  for (const element of elements(root)) {
    if (under.has(element) || !isOneProduct(itemTypes(element))) continue;
    if (!wordsOf(element, 'itemprop').some((name) => OTHERS.includes(name))) main += 1;
    // only outermost products are walked, so each element is walked once
    for (const each of elements(element)) under.add(each);
  }
  return main;
}

function judged(root: HTMLElement, data: JsonLd, is: string, sure: boolean): Finding {
  const warn = (rest: string): Finding => ({ status: 'warn', message: `${is}${rest}` });
  const empty = emptyList(root, data);
  if (empty !== undefined) return warn(`, and its ${empty} gives no list of entries`);
  const entries = markedUp(root, data);
  if (entries >= MANY) return warn(`, and it marks up ${some(entries)} without a list`);
  const none = ' and has no ItemList or other list of its entries';
  if (!sure) return warn(none);
  // a product page can carry the marks of a listing, beside its related products
  if (Math.max(mainInJsonLd(data), mainInMicrodata(root)) === 1) return warn(', but its structured data describes one product');
  // the broken block may hold the list
  return data.broken.length > 0
    ? warn(' and no list was read; fix structured-data-valid first, as a block is broken')
    : { status: 'fail', message: `${is}${none}` };
}

export const listingStructuredData: Check = {
  rule: 'listing-structured-data',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const data = readJsonLd(root, page.response.finalUrl);
    const list = listOf(root, data);
    if (list !== null) return { status: 'pass', message: `the page has ${list}` };
    const found = listing(page, data);
    return found === null
      ? { status: 'skip', message: 'the page is not clearly a listing and has no list with entries' }
      : judged(root, data, `the page is a listing (${found.why})`, found.sure);
  },
};
