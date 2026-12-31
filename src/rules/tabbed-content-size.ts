import { lengthOf, pageHtml, visibleText, type Check } from '../own/check.ts';
import { panelGroups } from '../own/panels.ts';

const FITS = 50_000;           // characters in all panels
const TOO_MANY = 100_000;

export const tabbedContentSize: Check = {
  rule: 'tabbed-content-size',
  judges: 'page',
  async run(page) {
    const groups = panelGroups(pageHtml(page));
    if (groups.length === 0) return { status: 'skip', message: 'the page has no tabs or accordions' };
    const panels = groups.flatMap((group) => group.panels);
    const length = panels.reduce((sum, { element }) => sum + lengthOf(visibleText(element)), 0);
    const message = `the ${panels.length} panels of ${groups.length} groups of tabs and accordions hold ${length} characters in all`;
    if (length <= FITS) return { status: 'pass', message };
    return { status: length <= TOO_MANY ? 'warn' : 'fail', message };
  },
};
