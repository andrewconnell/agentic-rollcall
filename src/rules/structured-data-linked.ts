// Never a fail: many sites publish entities that no `@id` joins, and a
// reference may point to an entity of another page.
import { pageHtml, type Check } from '../own/check.ts';
import { readJsonLd } from '../own/json-ld.ts';

// parts of the page's layout, with nothing to link to
const APART = new Set(['BreadcrumbList', 'WebPageElement', 'SiteNavigationElement']);

export const structuredDataLinked: Check = {
  rule: 'structured-data-linked',
  judges: 'page',
  async run(page) {
    const data = readJsonLd(pageHtml(page), page.response.finalUrl);
    if (data.broken.length > 0) {
      return { status: 'skip', message: 'a JSON-LD block is broken; fix structured-data-valid first' };
    }
    const own = data.entities.filter(({ top, types }) => top && !types.some((type) => APART.has(type)));
    if (own.length < 2) return { status: 'skip', message: 'fewer than two entities of its own to link' };
    if (data.entities.some(({ id, types }) => id !== null && types.length > 0 && data.references.has(id))) {
      return { status: 'pass', message: 'entities of the page point to each other by @id' };
    }
    const why = data.references.size > 0 || data.entities.some(({ id }) => id !== null)
      ? 'no reference leads to one of them' : 'no node has an @id to point to';
    return { status: 'warn', message: `${own.length} entities of the page, and ${why}` };
  },
};
