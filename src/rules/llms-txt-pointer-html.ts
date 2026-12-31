// What a reader of the page sees is judged, menus included. A pointer that only
// the source or a header holds is lost when a page is turned into text.
import {
  elements, isHidden, isEarly, lengthOf, oneLine, pageHtml, pageText, tagOf, type Check, type Page,
} from '../own/check.ts';
import { readLinkHeader } from '../own/link-header.ts';
import { NAME, nothingToPointTo, PATH, pointsToIndex } from './llms-txt-pointer-markdown.ts';

const linksToIndex = (element: ReturnType<typeof elements>[number]): boolean =>
  pointsToIndex(element.getAttribute('href') ?? '');

// how many characters of the shown text come before the first pointer, or null when it has none
function pointerIn(page: Page, shown: string): number | null {
  const root = pageHtml(page);
  const found: number[] = [];
  const written = PATH.exec(shown);
  if (written !== null) found.push(lengthOf(shown.slice(0, written.index)));
  const link = elements(root, isHidden).find((element) => tagOf(element) === 'a' && linksToIndex(element));
  if (link !== undefined) found.push(lengthOf(pageText(root, isHidden, (element) => element === link)));
  return found.length === 0 ? null : Math.min(...found);
}

// whether the served HTML or the `Link` header has a pointer at all
const inSource = (page: Page): boolean => PATH.test(page.response.body)
  || elements(pageHtml(page)).some((element) => ['a', 'link'].includes(tagOf(element)) && linksToIndex(element))
  || readLinkHeader(page.response.headers.get('link') ?? '').some((link) => pointsToIndex(link.target));

export const llmsTxtPointerHtml: Check = {
  rule: 'llms-txt-pointer-html',
  judges: 'page',
  async run(page, ctx) {
    const none = await nothingToPointTo(ctx);
    if (none !== null) return none;
    const url = page.response.finalUrl;
    const shown = oneLine(pageText(pageHtml(page), isHidden));
    const before = pointerIn(page, shown);
    if (before !== null) {
      return isEarly(before, lengthOf(shown))
        ? { status: 'pass', message: `${url} points to llms.txt near the start of its text` }
        : { status: 'warn', message: `${url} points to llms.txt only after ${before} characters of text` };
    }
    if (NAME.test(shown)) return { status: 'warn', message: `${url} names llms.txt, but gives no path or link to it` };
    return inSource(page)
      ? { status: 'warn', message: `${url} has llms.txt only where a reader of the page does not see it` }
      : { status: 'fail', message: `${url} does not mention llms.txt` };
  },
};
