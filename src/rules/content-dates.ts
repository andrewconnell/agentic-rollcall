// The date of an article, in a form that a machine reads. A date that only the
// text shows is a warning: the reader has it, a program has to guess it.
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { cut, elements, isHidden, oneLine, pageHtml, pageText, tagOf, visibleText, type Check } from '../own/check.ts';
import { ARTICLE_TYPES, microdataValue, readJsonLd, type JsonLd } from '../own/json-ld.ts';
import { editorial } from '../own/page-kind.ts';

const PROPERTIES = ['datePublished', 'dateModified'];
const METAS = new Set(['article:published_time', 'article:modified_time']);
// a month or a day, the day with or without a time
const DATE = /^(\d{4})-(\d{2})(?:-(\d{2})(?:[T ]\d.*)?)?$/;

const MONTH = '(?:jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]{0,6}\\.?';
// the ways a text writes a whole date: in English, or in digits
const IN_TEXT = new RegExp(`\\b(?:${MONTH} \\d{1,2}(?:st|nd|rd|th)?,? \\d{4}|\\d{1,2} ${MONTH},? \\d{4}`
  + '|\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\.\\d{1,2}\\.\\d{4})\\b', 'i');

function isDate(value: string): boolean {
  const found = DATE.exec(value);
  if (found === null) return false;
  const [year, month, day] = [Number(found[1]), Number(found[2]), Number(found[3] ?? 1)];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

interface Dated { place: string; value: string }

function inData({ entities }: JsonLd): Dated[] {
  return entities.filter(({ types }) => types.some((type) => ARTICLE_TYPES.has(type)))
    .flatMap(({ properties }) => PROPERTIES.flatMap((place) => [properties[place]].flat().flatMap((written) => {
      const value: unknown = isObject(written) ? written['@value'] : written;
      return typeof value === 'string' || typeof value === 'number' ? [{ place, value: String(value) }] : [];
    })));
}

// the <time> elements in <main> and <article>, each once
function times(shown: HTMLElement[]): Dated[] {
  const inside = new Set<HTMLElement>();
  const found: Dated[] = [];
  for (const container of shown) {
    if (!['main', 'article'].includes(tagOf(container)) || inside.has(container)) continue;
    for (const element of elements(container, isHidden)) {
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

function datesOf(root: HTMLElement, data: JsonLd): Dated[] {
  const shown = elements(root, isHidden);
  const metas = shown.filter((element) => tagOf(element) === 'meta').map((element) => ({
    place: (element.getAttribute('property') ?? element.getAttribute('name') ?? '').trim().toLowerCase(),
    value: element.getAttribute('content') ?? '',
  })).filter(({ place }) => METAS.has(place));
  const items = PROPERTIES.map((name) => ({ place: `itemprop="${name}"`, value: microdataValue(root, name) ?? '' }));
  return [...inData(data), ...metas, ...items, ...times(shown)]
    .map(({ place, value }) => ({ place, value: oneLine(value) }))
    .filter(({ value }) => value !== '');
}

export const contentDates: Check = {
  rule: 'content-dates',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const data = readJsonLd(root, page.response.finalUrl);
    const why = editorial(page, data);
    if (why === null) return { status: 'skip', message: 'the page is not clearly an article' };
    const dates = datesOf(root, data);
    const valid = dates.find(({ value }) => isDate(value));
    if (valid !== undefined) return { status: 'pass', message: `${valid.place} gives the date ${cut(valid.value)}` };
    const [first] = dates;
    if (first !== undefined) {
      return { status: 'warn', message: `no valid date: ${first.place} says ${cut(first.value)}` };
    }
    const written = IN_TEXT.exec(pageText(root, isHidden));
    if (written !== null) return { status: 'warn', message: `the page shows the date ${written[0]} only as text` };
    // the broken block may hold the date
    return data.broken.length > 0
      ? { status: 'warn', message: 'no date was read; fix structured-data-valid first, as a block is broken' }
      : { status: 'fail', message: `the page is an article (${why}) and gives no date` };
  },
};
