// The names that an element gets from other than the text a reader sees, for
// the checks of links and images.
import type { HTMLElement } from 'node-html-parser';
import { cut, oneLine, tagOf, visibleText, type Reading } from './check.ts';

const IDS = 10;          // read of one aria-labelledby
const NAME = 201;        // characters that a name needs: `cut` keeps 200
const BUDGET = 500_000;  // what reading all the named elements of a page may cost, as `visibleText` counts it

// an element with a label is read as it, and an image as its alternative text
function altOf(element: HTMLElement): string | undefined {
  const label = element.getAttribute('aria-label');
  if (label !== undefined && oneLine(label) !== '') return label;
  return tagOf(element) === 'img' ? element.getAttribute('alt') : undefined;
}

/** The text of an element, with its label or alternative text in place of what it holds. */
export const textOf = (element: HTMLElement, reading: Reading = {}): string =>
  oneLine(visibleText(element, { ...reading, standsFor: altOf }));

/** What the `title` of an element says. */
export const titled = (element: HTMLElement): string => oneLine(element.getAttribute('title') ?? '');

/**
 * Reads the name that `aria-labelledby` gives an element, '' for none. `all`
 * is every element of the page, as a hidden one can name another. A page can
 * name a large one from every link, so each is read once and kept short. Named
 * elements can hold one another, so the reading of them all has a bound too:
 * beyond it, a reference reads as one that is not there.
 */
export function labelReader(all: HTMLElement[]): (element: HTMLElement) => string {
  const byId = new Map<string, HTMLElement>();
  for (const element of all) {
    const id = element.getAttribute('id');
    if (id !== undefined && id !== '' && !byId.has(id)) byId.set(id, element);
  }
  const read = new Map<string, string>();
  const bound = { characters: NAME, left: BUDGET };
  const labelOf = (id: string): string => {
    const element = byId.get(id);
    if (element === undefined) return '';
    const text = read.get(id) ?? cut(textOf(element, { bound }));
    read.set(id, text);
    return text;
  };
  return (element) => {
    const ids = (element.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).slice(0, IDS);
    return oneLine(ids.map(labelOf).join(' '));
  };
}
