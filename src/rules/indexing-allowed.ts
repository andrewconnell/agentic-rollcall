// A directive scoped to one crawler still hides the page from that one, so it counts.
import { cut, type Check } from '../own/check.ts';
import { robotsDirectives } from '../own/indexing.ts';

// keeps the page out of search, or bars quoting it
const BARS = /^(noindex|none|nosnippet|max-snippet\s*:\s*0)$/;

export const indexingAllowed: Check = {
  rule: 'indexing-allowed',
  judges: 'page',
  async run(page) {
    const barred = robotsDirectives(page).filter(({ names }) => names.some((name) => BARS.test(name)));
    // the first meta element, and the header
    const meta = barred.find(({ place }) => place !== 'X-Robots-Tag');
    const header = barred.find(({ place }) => place === 'X-Robots-Tag');
    const found = [meta, header].flatMap((each) => (each === undefined ? [] : [`${each.place} says ${cut(each.value)}`]));
    return found.length === 0
      ? { status: 'pass', message: 'no robots directive hides the page or bars quoting it' }
      : { status: 'fail', message: found.join(' and ') };
  },
};
