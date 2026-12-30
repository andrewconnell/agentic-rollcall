import type { HTMLElement } from 'node-html-parser';
import {
  cut, elements, isAriaHidden, oneLine, pageHtml, tagOf, visibleText, type Check,
} from '../own/check.ts';

const VAGUE = new Set(['click here', 'here', 'read more', 'more', 'link']);

// an image is read as its alternative text
function altOf(element: HTMLElement): string | undefined {
  if (tagOf(element) === 'img') return element.getAttribute('alt');
  return tagOf(element) === 'svg' ? element.getAttribute('aria-label') : undefined;
}

// the link's name: aria-label, else what it holds, else title
function nameOf(link: HTMLElement): string {
  return oneLine(link.getAttribute('aria-label') ?? '')
    // a link left open holds the next one, whose text is not its own
    || oneLine(visibleText(link, { skips: isAriaHidden, ends: (inner) => tagOf(inner) === 'a', standsFor: altOf }))
    || oneLine(link.getAttribute('title') ?? '');
}

export const linkText: Check = {
  rule: 'link-text',
  judges: 'page',
  async run(page) {
    const links = elements(pageHtml(page))
      .filter((element) => tagOf(element) === 'a' && element.hasAttribute('href') && !isAriaHidden(element))
      .map((element) => ({ href: cut(element.getAttribute('href')!), name: nameOf(element) }));
    const unnamed = links.filter(({ name }) => name === '');
    if (unnamed.length > 0) {
      return { status: 'fail', message: `${unnamed.length} with no text, the first with href="${unnamed[0]!.href}"` };
    }
    const vague = links.filter(({ name }) => VAGUE.has(name.toLowerCase()));
    if (vague.length === 0) return { status: 'pass', message: 'every link has text that says where it goes' };
    const { name, href } = vague[0]!;
    return { status: 'warn', message: `${vague.length} with vague text, the first "${name}" on href="${href}"` };
  },
};
