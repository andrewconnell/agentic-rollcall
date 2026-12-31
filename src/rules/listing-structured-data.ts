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
const MANY = 5;                  // entries marked up one by one
const FEW = 2;                   // entries that a collection names

const some = (count: number): string => `${count} ${count === 1 ? 'entry' : 'entries'}`;
const a = (type: string): string => `${/^[AEIOU]/.test(type) ? 'an' : 'a'} ${type}`;

// what a property holds, each value of a list and of a JSON-LD @list by itself
const valuesOf = (value: unknown): unknown[] => [value].flat().flatMap((each) =>
  (isObject(each) && ('@list' in each || '@set' in each) ? [each['@list'] ?? each['@set']].flat() : [each]));

const entriesOf = ({ properties }: Entity): number =>
  valuesOf(properties['itemListElement']).filter((each) => each !== undefined && each !== null && each !== '').length;

const partsOf = ({ properties }: Entity): number =>
  PARTS.reduce((sum, name) => sum + valuesOf(properties[name]).filter(isObject).length, 0);

const typeIn = (types: Iterable<string>, of: ReadonlySet<string>): string | undefined =>
  [...types].find((type) => of.has(type));

// how the page gives a list with entries, or null
function listOf(root: HTMLElement, data: JsonLd): string | null {
  for (const entity of data.entities) {
    const type = typeIn(entity.types, LISTS);
    const count = type === undefined ? 0 : entriesOf(entity);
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

// how many entries are marked up one by one, and how many of them are products
function markedUp(root: HTMLElement, data: JsonLd): { entries: number; products: number } {
  const found = [data.entities.map(({ types }) => types), elements(root).map(itemTypes)].map((items) => ({
    entries: items.filter((types) => types.some(isEntry)).length,
    products: items.filter((types) => types.some((type) => ONE_PRODUCT.has(type))).length,
  }));
  return {
    entries: Math.max(...found.map(({ entries }) => entries)),
    products: Math.max(...found.map(({ products }) => products)),
  };
}

function judged(root: HTMLElement, data: JsonLd, is: string, sure: boolean): Finding {
  const warn = (rest: string): Finding => ({ status: 'warn', message: `${is}${rest}` });
  const empty = emptyList(root, data);
  if (empty !== undefined) return warn(`, and its ${empty} gives no list of entries`);
  const { entries, products } = markedUp(root, data);
  if (entries >= MANY) return warn(`, and it marks up ${some(entries)} without a list`);
  const none = ' and has no ItemList or other list of its entries';
  if (!sure) return warn(none);
  // a product page can carry the marks of a listing, beside its related products
  if (products === 1) return warn(', but its structured data describes one product');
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
