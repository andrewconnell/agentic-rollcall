// The search is asked for a word that the site is likely to have: one from the
// title of its home page.
import { cut, elements, homePage, isHtml, tagOf, visibleText, type Check } from '../own/check.ts';
import { readFile } from '../own/files.ts';

// an http(s) URL, its slashes escaped or not as JSON may write them, or a markdown link.
// Neither part of the link can hold a bracket that starts another try, so no body stalls it
const NAMES_A_PAGE = /https?:(?:\\?\/){2}[^\s"'<>\\/]|\]\([^()\s]+\)/i;
// statuses that say something is there
const GUARDED = [400, 401, 403, 405];

/** The longest word of 4 or more letters in the title, the first of equal length; 'about' for none. */
function searchWord(title: string): string {
  let longest = '';
  let length = 3;
  for (const [word] of title.matchAll(/\p{L}[\p{L}\p{M}]*/gu)) {
    const letters = [...word].length;
    if (letters > length) [longest, length] = [word, letters];
  }
  return longest.toLowerCase() || 'about';
}

export const agentSearch: Check = {
  rule: 'agent-search',
  judges: 'site',
  async run(ctx) {
    const { root } = await homePage(ctx);
    const title = elements(root, (element) => tagOf(element) === 'svg')
      .find((element) => tagOf(element) === 'title');
    // a title holds only text: any element in it came from a tag left open
    const word = searchWord(title === undefined ? '' : visibleText(title, { ends: () => true }));
    const response = await readFile(ctx, `/.well-known/search?q=${encodeURIComponent(word)}`);
    const { status, body } = response;
    const url = cut(response.url);
    if (GUARDED.includes(status)) {
      return { status: 'warn', message: `${url} answered ${status}: something is there, but it gave no results` };
    }
    if (status !== 200) return { status: 'fail', message: `${url} answered ${status}` };
    if (isHtml(response)) return { status: 'fail', message: `${url} answered with an HTML page` };
    return NAMES_A_PAGE.test(body)
      ? { status: 'pass', message: `${url} answers with pages` }
      : { status: 'warn', message: `${url} answers, but names no page` };
  },
};
