// A directive scoped to one crawler still hides the page from that one, so it counts.
import { cut, elements, pageHtml, tagOf, type Check } from '../own/check.ts';

// the meta tags for every crawler, and for one that search depends on
const NAMES = new Set(['robots', 'googlebot', 'googlebot-news', 'bingbot']);
// keeps the page out of search, or bars quoting it
const BARS = /^(noindex|none|nosnippet|max-snippet\s*:\s*0)$/;

// `value` lists directives, each maybe after the name of the crawler it is for
const bars = (value: string): boolean => value.split(',').some((part) => BARS.test(
  // these two directives have a colon of their own
  part.trim().toLowerCase().replace(/^(?!max-|unavailable_after)[^:]*:\s*/, ''),
));

export const indexingAllowed: Check = {
  rule: 'indexing-allowed',
  judges: 'page',
  async run(page) {
    const meta = elements(pageHtml(page))
      .filter((element) => tagOf(element) === 'meta')
      .map((element) => ({
        name: element.getAttribute('name')?.toLowerCase() ?? '',
        content: element.getAttribute('content') ?? '',
      }))
      .find(({ name, content }) => NAMES.has(name) && bars(content));
    const header = page.response.headers.get('x-robots-tag') ?? '';
    const found = [
      ...(meta === undefined ? [] : [`<meta name="${meta.name}"> says ${cut(meta.content)}`]),
      ...(bars(header) ? [`X-Robots-Tag says ${cut(header)}`] : []),
    ];
    return found.length === 0
      ? { status: 'pass', message: 'no robots directive hides the page or bars quoting it' }
      : { status: 'fail', message: found.join(' and ') };
  },
};
