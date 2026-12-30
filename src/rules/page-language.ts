import { cut, elements, pageHtml, tagOf, type Check } from '../own/check.ts';

// the shape of a BCP 47 tag: a language of 2 or 3 letters, or a private or old one, then subtags
const CODE = /^([a-z]{2,3}(-[a-z0-9]{1,8})*|[xi](-[a-z0-9]{1,8})+)$/i;

export const pageLanguage: Check = {
  rule: 'page-language',
  judges: 'page',
  async run(page) {
    const root = elements(pageHtml(page)).find((element) => tagOf(element) === 'html');
    if (root === undefined) return { status: 'fail', message: 'the page has no <html> element to declare a lang' };
    const lang = root.getAttribute('lang')?.trim() ?? '';
    if (lang === '') return { status: 'fail', message: '<html> declares no lang' };
    return CODE.test(lang)
      ? { status: 'pass', message: `the page declares lang="${cut(lang)}"` }
      : { status: 'fail', message: `lang="${cut(lang)}" is not a language code` };
  },
};
