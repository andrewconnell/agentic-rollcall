import type { HTMLElement } from 'node-html-parser';
import { cut, elements, isHidden, pageHtml, tagOf, type Check } from '../own/check.ts';
import { labelReader, textOf, titled } from '../own/labels.ts';

const VAGUE = new Set(['click here', 'here', 'read more', 'more', 'link']);

// the link's name: what aria-labelledby points at, else its aria-label or what it holds, else title
function nameOf(link: HTMLElement, labelledBy: (element: HTMLElement) => string): string {
  return labelledBy(link)
    // a link left open holds the next one, whose text is not its own
    || textOf(link, { skips: isHidden, ends: (inner) => tagOf(inner) === 'a' })
    || titled(link);
}

const count = (links: number): string => `${links} link${links === 1 ? '' : 's'}`;

export const linkText: Check = {
  rule: 'link-text',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const labelledBy = labelReader(elements(root));
    const links = elements(root, isHidden)
      .filter((element) => tagOf(element) === 'a' && element.hasAttribute('href'))
      .map((element) => ({ href: cut(element.getAttribute('href')!), name: nameOf(element, labelledBy) }));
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
