import type { HTMLElement } from 'node-html-parser';
import {
  cut, elements, isAriaHidden, oneLine, pageHtml, tagOf, visibleText, type Check, type Reading,
} from '../own/check.ts';

const VAGUE = new Set(['click here', 'here', 'read more', 'more', 'link']);
const IDS = 10;          // read of one aria-labelledby

// an element with a label is read as it, and an image as its alternative text
function altOf(element: HTMLElement): string | undefined {
  const label = element.getAttribute('aria-label');
  if (label !== undefined && oneLine(label) !== '') return label;
  return tagOf(element) === 'img' ? element.getAttribute('alt') : undefined;
}

const textOf = (element: HTMLElement, reading: Reading = {}): string =>
  oneLine(visibleText(element, { ...reading, standsFor: altOf }));

// The text of the element with an id. A page can name a large one from every
// link, so each is read once and kept short.
function labelsOf(all: HTMLElement[]): (id: string) => string {
  const byId = new Map<string, HTMLElement>();
  for (const element of all) {
    const id = element.getAttribute('id');
    if (id !== undefined && id !== '' && !byId.has(id)) byId.set(id, element);
  }
  const read = new Map<string, string>();
  return (id) => {
    const element = byId.get(id);
    if (element === undefined) return '';
    const text = read.get(id) ?? cut(textOf(element));
    read.set(id, text);
    return text;
  };
}

// the link's name: what aria-labelledby points at, else its aria-label or what it holds, else title
function nameOf(link: HTMLElement, labelOf: (id: string) => string): string {
  const ids = (link.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).slice(0, IDS);
  return oneLine(ids.map(labelOf).join(' '))
    // a link left open holds the next one, whose text is not its own
    || textOf(link, { skips: isAriaHidden, ends: (inner) => tagOf(inner) === 'a' })
    || oneLine(link.getAttribute('title') ?? '');
}

const count = (links: number): string => `${links} link${links === 1 ? '' : 's'}`;

export const linkText: Check = {
  rule: 'link-text',
  judges: 'page',
  async run(page) {
    const all = elements(pageHtml(page));
    const labelOf = labelsOf(all);
    const links = all
      .filter((element) => tagOf(element) === 'a' && element.hasAttribute('href') && !isAriaHidden(element))
      .map((element) => ({ href: cut(element.getAttribute('href')!), name: nameOf(element, labelOf) }));
    const unnamed = links.filter(({ name }) => name === '');
    if (unnamed.length > 0) {
      const { href } = unnamed[0]!;
      return { status: 'fail', message: `${count(unnamed.length)} with no text, the first with href="${href}"` };
    }
    const vague = links.filter(({ name }) => VAGUE.has(name.toLowerCase()));
    if (vague.length === 0) return { status: 'pass', message: 'every link has text that says where it goes' };
    const { name, href } = vague[0]!;
    return { status: 'warn', message: `${count(vague.length)} with vague text, the first "${name}" on href="${href}"` };
  },
};
