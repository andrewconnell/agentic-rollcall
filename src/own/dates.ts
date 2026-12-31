// The dates that an article states for a machine, and what day each one means.
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { ownElements } from './article.ts';
import { elements, isHidden, oneLine, tagOf, visibleText } from './check.ts';
import { ARTICLE_TYPES, microdataValue, type JsonLd } from './json-ld.ts';

const PROPERTIES = ['datePublished', 'dateModified'];
const METAS = new Set(['article:published_time', 'article:modified_time']);
// a month or a day, the day with or without a time
const DATE = /^(\d{4})-(\d{2})(?:-(\d{2})(?:[T ]\d.*)?)?$/;

/** The last millisecond, UTC, of the day or the month that `value` names, or null when it is no valid date. */
export function lastMoment(value: string): number | null {
  const found = DATE.exec(value);
  if (found === null) return null;
  const [year, month, day] = [Number(found[1]), Number(found[2]), Number(found[3] ?? 1)];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return (found[3] === undefined ? Date.UTC(year, month, 1) : Date.UTC(year, month - 1, day + 1)) - 1;
}

export interface Dated { place: string; value: string }

function inData({ entities }: JsonLd): Dated[] {
  return entities.filter(({ types }) => types.some((type) => ARTICLE_TYPES.has(type)))
    .flatMap(({ properties }) => PROPERTIES.flatMap((place) => [properties[place]].flat().flatMap((written) => {
      const value: unknown = isObject(written) ? written['@value'] : written;
      return typeof value === 'string' || typeof value === 'number' ? [{ place, value: String(value) }] : [];
    })));
}

type Skips = ((element: HTMLElement) => boolean) | undefined;

// the article's own <time> elements in <main> and <article>, each once
function times(own: HTMLElement[], skips: Skips): Dated[] {
  const inside = new Set<HTMLElement>();
  const found: Dated[] = [];
  for (const container of own) {
    if (!['main', 'article'].includes(tagOf(container)) || inside.has(container)) continue;
    for (const element of ownElements(container, skips)) {
      inside.add(element);
      if (tagOf(element) !== 'time') continue;
      const datetime = element.getAttribute('datetime');
      // without the attribute, the text is the value
      found.push(datetime === undefined
        ? { place: '<time>', value: visibleText(element, { ends: (inner) => tagOf(inner) === 'time' }) }
        : { place: '<time datetime>', value: datetime });
    }
  }
  return found;
}

/** Every date that the article states for a machine, valid or not, with the place that says it. `skips` leaves out elements of the page. */
export function datesOf(root: HTMLElement, data: JsonLd, skips?: Skips): Dated[] {
  const metas = elements(root, isHidden).filter((element) => tagOf(element) === 'meta').map((element) => ({
    place: (element.getAttribute('property') ?? element.getAttribute('name') ?? '').trim().toLowerCase(),
    value: element.getAttribute('content') ?? '',
  })).filter(({ place }) => METAS.has(place));
  const own = ownElements(root, skips);
  const items = PROPERTIES.map((name) => ({ place: `itemprop="${name}"`, value: microdataValue(root, name, own) ?? '' }));
  return [...inData(data), ...metas, ...items, ...times(own, skips)]
    .map(({ place, value }) => ({ place, value: oneLine(value) }))
    .filter(({ value }) => value !== '');
}
