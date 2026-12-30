import { elements, pageHtml, roleOf, tagOf, type Check } from '../own/check.ts';

export const semanticLandmarks: Check = {
  rule: 'semantic-landmarks',
  judges: 'page',
  async run(page) {
    return elements(pageHtml(page)).some((element) => tagOf(element) === 'main' || roleOf(element) === 'main')
      ? { status: 'pass', message: 'the page marks its main content' }
      : { status: 'fail', message: 'the page has no <main> element and no role="main"' };
  },
};
