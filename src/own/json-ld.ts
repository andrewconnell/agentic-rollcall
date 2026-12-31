// The structured data of a page: its JSON-LD as entities, and the types that
// microdata and RDFa give. JSON-LD is read as written, not expanded: a
// `@context` is only asked whether it is there.
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { elements, oneLine, scriptText, tagOf, visibleText } from './check.ts';

export interface Entity {
  types: string[];                       // without `schema:` or `http(s)://schema.org/`
  id: string | null;                     // `@id`, resolved against the page's URL
  properties: Record<string, unknown>;   // of every node with this `@id`, joined; `@` keys left out
  top: boolean;                          // the root of a block, or an entry of a root array or of `@graph`
}

export interface JsonLd {
  blocks: number;                        // JSON-LD scripts with text
  broken: Array<{ block: number; reason: string }>;   // counted from 1
  bare: number[];                        // blocks without `@context`, or without any `@type`
  entities: Entity[];
  references: Set<string>;               // `@id`s that another node points to: by `@id` alone, or a top node's from within
}

export const ARTICLE_TYPES: ReadonlySet<string> = new Set([
  'Article', 'NewsArticle', 'AnalysisNewsArticle', 'BackgroundNewsArticle', 'OpinionNewsArticle',
  'ReportageNewsArticle', 'ReviewNewsArticle', 'BlogPosting', 'LiveBlogPosting', 'TechArticle',
  'ScholarlyArticle', 'Report', 'AdvertiserContentArticle', 'SatiricalArticle',
]);

export const PRODUCT_TYPES: ReadonlySet<string> = new Set([
  'Product', 'ProductGroup', 'ProductModel', 'IndividualProduct', 'Vehicle', 'Car', 'Book',
  'SoftwareApplication', 'WebApplication', 'MobileApplication', 'VideoGame', 'Service', 'Offer',
  'AggregateOffer',
]);

// the most objects and lists read from one page
const MOST_NODES = 10_000;

const SCHEMA = /^(?:schema:|https?:\/\/(?:www\.)?schema\.org\/)/i;
const typeName = (type: string): string => type.trim().replace(SCHEMA, '');

// old habits that hide a script's text from old browsers: a comment or CDATA around it
const WRAPPED = /^(?:\/\/|\/\*)?\s*(?:<!--|<!\[CDATA\[)\s*(?:\*\/)?/;

// without such a wrapper; its end is cut piece by piece, as a pattern would backtrack
function unwrapped(text: string): string {
  const open = WRAPPED.exec(text);
  if (open === null) return text;
  let rest = text.slice(open[0].length).trimEnd();
  for (const end of [['*/'], ['-->', ']]>'], ['//', '/*']]) {
    const found = end.find((each) => rest.endsWith(each));
    if (found !== undefined) rest = rest.slice(0, -found.length).trimEnd();
  }
  return rest;
}

function parsed(text: string): { value: object } | { reason: string } {
  let value: unknown;
  try {
    value = JSON.parse(unwrapped(text)) as unknown;
  } catch {
    return { reason: 'is not JSON' };
  }
  return typeof value === 'object' && value !== null ? { value } : { reason: 'is not an object or a list' };
}

function resolved(id: string, url: string): string {
  try {
    return new URL(id, url).href;
  } catch {
    return id;
  }
}

const isScript = (element: HTMLElement): boolean => tagOf(element) === 'script'
  && (element.getAttribute('type') ?? '').split(';')[0]!.trim().toLowerCase() === 'application/ld+json';

// an entity while its nodes are gathered
interface Gathered { types: Set<string>; id: string | null; values: Map<string, unknown[]>; top: boolean }

export function readJsonLd(root: HTMLElement, url: string): JsonLd {
  const data: JsonLd = { blocks: 0, broken: [], bare: [], entities: [], references: new Set() };
  const gathered: Gathered[] = [];
  const byId = new Map<string, Gathered>();
  // the `@id`s of the nodes that say something, at the top and nested
  const atTop = new Set<string>();
  const nested = new Set<string>();
  // per block with a `@context`: whether a node has a type, and the `@id`s that may get one elsewhere
  const untyped: Array<{ block: number; ids: string[] }> = [];
  let left = MOST_NODES;

  for (const script of elements(root).filter(isScript)) {
    const text = scriptText(script).trim();
    if (text === '') continue;
    data.blocks += 1;
    const block = data.blocks;
    const read = parsed(text);
    if ('reason' in read) {
      data.broken.push({ block, reason: read.reason });
      continue;
    }
    const roots: unknown[] = Array.isArray(read.value) ? read.value : [read.value];
    const context = roots.length > 0 && roots.every((each) => !isObject(each) || '@context' in each);
    let typed = false;
    const ids: string[] = [];

    // a list of its own, as a page can nest deeper than a call stack
    const stack: Array<{ value: unknown; top: boolean }> = [];
    const push = (values: unknown, top: boolean): void => {
      const list: unknown[] = Array.isArray(values) ? values : [values];
      for (let index = list.length - 1; index >= 0; index -= 1) {
        const value = list[index];
        if (typeof value === 'object' && value !== null) stack.push({ value, top });
      }
    };
    push(read.value, true);
    for (let next = stack.pop(); next !== undefined && left > 0; next = stack.pop()) {
      left -= 1;
      const { value, top } = next;
      if (!isObject(value)) {
        push(value, top);
        continue;
      }
      if ('@value' in value) continue;                 // a literal, not a node
      const id = typeof value['@id'] === 'string' ? resolved(value['@id'], url) : null;
      if (id !== null) value['@id'] = id;              // for `nameOf`, which is not given the URL
      const written: unknown[] = [value['@type']].flat();
      const types = written.filter((type) => typeof type === 'string').map(typeName);
      const keys = Object.keys(value).filter((key) => !key.startsWith('@'));
      typed ||= types.length > 0;
      if (id !== null) ids.push(id);
      if (types.length === 0 && keys.length === 0 && id !== null && !('@graph' in value)) {
        if (!top) data.references.add(id);
      } else if (types.length > 0 || id !== null) {
        if (id !== null) (top ? atTop : nested).add(id);
        let entity = id === null ? undefined : byId.get(id);
        if (entity === undefined) {
          entity = { types: new Set(), id, values: new Map(), top };
          gathered.push(entity);
          if (id !== null) byId.set(id, entity);
        }
        entity.top ||= top;
        for (const type of types) entity.types.add(type);
        for (const key of keys) {
          const values = entity.values.get(key);
          if (values === undefined) entity.values.set(key, [value[key]]);
          else values.push(value[key]);
        }
      }
      // in the order written: what is pushed last is read first
      const under = keys.concat(['@graph', '@list', '@set'].filter((key) => key in value));
      for (let index = under.length - 1; index >= 0; index -= 1) {
        const key = under[index]!;
        push(value[key], key === '@graph');
      }
    }
    if (!context) data.bare.push(block);
    else if (!typed) untyped.push({ block, ids });
  }

  for (const { block, ids } of untyped) {
    // the types of an entity can be in another block
    if (!ids.some((id) => (byId.get(id)?.types.size ?? 0) > 0)) data.bare.push(block);
  }
  data.bare.sort((a, b) => a - b);
  // a nested node that says more than its `@id` still points to the top node of that `@id`
  for (const id of nested) if (atTop.has(id)) data.references.add(id);
  data.entities = gathered.map(({ types, id, values, top }) => ({
    types: [...types],
    id,
    properties: Object.fromEntries([...values].map(([key, all]) => [key, all.length === 1 ? all[0] : all.flat()])),
    top,
  }));
  return data;
}

// the words that the attribute `name` of an element lists
const words = (element: HTMLElement, name: string): string[] =>
  oneLine(element.getAttribute(name) ?? '').split(' ').filter((word) => word !== '');

const typesIn = (root: HTMLElement, attribute: string): Set<string> =>
  new Set(elements(root).flatMap((element) => words(element, attribute).map(typeName)));

/** The types that one element's `itemtype` gives. */
export const itemTypes = (element: HTMLElement): string[] => words(element, 'itemtype').map(typeName);

/** The types that microdata gives, from `itemtype`. */
export const microdataTypes = (root: HTMLElement): Set<string> => typesIn(root, 'itemtype');

/** The types that RDFa gives, from `typeof`; the vocabulary is not asked. */
export const rdfaTypes = (root: HTMLElement): Set<string> => typesIn(root, 'typeof');

// the attribute that holds the value of an element's `itemprop`
const VALUE_IN: Record<string, string> = {
  meta: 'content', a: 'href', area: 'href', link: 'href', img: 'src', time: 'datetime', data: 'value',
};

/** The value of the first `itemprop` of that name among `among`, or null. */
export function microdataValue(root: HTMLElement, name: string, among = elements(root)): string | null {
  const element = among.find((each) => words(each, 'itemprop').includes(name));
  if (element === undefined) return null;
  const attribute = element.getAttribute('content') ?? element.getAttribute(VALUE_IN[tagOf(element)] ?? 'content');
  return oneLine(attribute ?? visibleText(element)) || null;
}

// each page's entities by `@id`, built once, as `nameOf` may be asked for each of them
const indexes = new WeakMap<JsonLd, Map<unknown, Entity>>();

function entityOf(data: JsonLd, id: unknown): Entity | undefined {
  let index = indexes.get(data);
  if (index === undefined) {
    index = new Map<unknown, Entity>(data.entities.flatMap((entity) => (entity.id === null ? [] : [[entity.id, entity] as const])));
    indexes.set(data, index);
  }
  return index.get(id);
}

/** A string, or the `name` of a node or of the entity it points to; the first of a list. */
export function nameOf(value: unknown, data: JsonLd): string | null {
  const followed = new Set<unknown>();
  let next: unknown = value;
  while (!followed.has(next)) {
    followed.add(next);
    if (typeof next === 'string') return oneLine(next) || null;
    if (Array.isArray(next)) {
      next = next[0];
    } else if (!isObject(next)) {
      break;
    } else if ('@value' in next) {
      next = next['@value'];
    } else if ('name' in next) {
      next = next['name'];
    } else {
      // the entity's own name, so that an entity that names itself by `@id` ends
      next = entityOf(data, next['@id'])?.properties['name'];
    }
  }
  return null;
}
