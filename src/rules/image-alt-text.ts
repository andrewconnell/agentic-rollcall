import { cut, elements, isHidden, pageHtml, roleOf, tagOf, type Check } from '../own/check.ts';
import { labelReader, textOf, titled } from '../own/labels.ts';

export const imageAltText: Check = {
  rule: 'image-alt-text',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const labelledBy = labelReader(elements(root));
    const bare = elements(root, isHidden).filter((element) => tagOf(element) === 'img'
      && !element.hasAttribute('alt') && !['presentation', 'none'].includes(roleOf(element))
      && (labelledBy(element) || textOf(element) || titled(element)) === '');
    if (bare.length === 0) return { status: 'pass', message: 'every image that needs alt has it' };
    const src = bare[0]!.getAttribute('src');
    const first = src === undefined ? 'no src' : `src="${cut(src)}"`;
    return { status: 'fail', message: `${bare.length} <img> without alt, the first with ${first}` };
  },
};
