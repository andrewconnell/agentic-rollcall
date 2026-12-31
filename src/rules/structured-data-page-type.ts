import { cut, pageHtml, type Check } from '../own/check.ts';
import { ARTICLE_TYPES, microdataTypes, PRODUCT_TYPES, rdfaTypes, readJsonLd } from '../own/json-ld.ts';
import { pageKind, type PageKind } from '../own/page-kind.ts';

const FITS: Record<PageKind['kind'], ReadonlySet<string>> = {
  article: new Set([
    ...ARTICLE_TYPES, 'SocialMediaPosting', 'DiscussionForumPosting', 'QAPage', 'FAQPage', 'HowTo', 'Recipe',
    'Review', 'Course', 'LearningResource', 'Event', 'JobPosting', 'VideoObject', 'PodcastEpisode', 'Dataset',
  ]),
  product: PRODUCT_TYPES,
};

const NAMED: Record<PageKind['kind'], string> = { article: 'an article', product: 'a product page' };

export const structuredDataPageType: Check = {
  rule: 'structured-data-page-type',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const data = readJsonLd(root, page.response.finalUrl);
    const types = [...new Set([
      ...data.entities.flatMap((entity) => entity.types), ...microdataTypes(root), ...rdfaTypes(root),
    ])];
    const kind = pageKind(page);
    const fitting = types.find((type) => (kind === null
      ? ARTICLE_TYPES.has(type) || PRODUCT_TYPES.has(type)
      : FITS[kind.kind].has(type)));
    if (fitting !== undefined) return { status: 'pass', message: `the structured data has the type ${fitting}` };
    if (kind === null) return { status: 'skip', message: 'no sign that the page is an article or a product page' };
    const is = `the page is ${NAMED[kind.kind]} (${kind.why})`;
    if (types.length > 0) {
      return { status: 'warn', message: `${is}, and its structured data has only ${cut(types.join(', '))}` };
    }
    // the broken block may hold the type
    return data.broken.length > 0
      ? {
        status: 'warn',
        message: `${is} and no structured data type was read; fix structured-data-valid first, as a block is broken`,
      }
      // no structured data declares the article, and its metadata can also mark a static page
      : { status: kind.kind === 'article' ? 'warn' : 'fail', message: `${is} and has no structured data type` };
  },
};
