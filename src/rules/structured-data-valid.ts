// schema.org demands no property, so a missing one only warns. The list is
// short on purpose: what no reasonable entity of the type is without.
import { pageHtml, type Check } from '../own/check.ts';
import { ARTICLE_TYPES, readJsonLd, type Entity } from '../own/json-ld.ts';

// for each type, what it needs; of the names in one list, one is enough
const NEEDS = new Map<string, string[][]>([
  ...['WebSite', 'Organization', 'Person', 'Product', 'Recipe', 'VideoObject']
    .map((type): [string, string[][]] => [type, [['name']]]),
  ...[...ARTICLE_TYPES].map((type): [string, string[][]] => [type, [['headline', 'name']]]),
  ['FAQPage', [['mainEntity']]],
  ['Question', [['acceptedAnswer', 'suggestedAnswer']]],
  ['BreadcrumbList', [['itemListElement']]],
  ['Offer', [['price', 'priceSpecification', 'lowPrice']]],
  ['AggregateOffer', [['price', 'priceSpecification', 'lowPrice']]],
  ['Event', [['name'], ['startDate']]],
]);

const given = (value: unknown): boolean =>
  value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && value.length === 0);

// a nested node may be a short mention, and so may a node that only says what an `@id` is
function asked({ id, top, properties }: Entity): boolean {
  const described = Object.keys(properties).length > 0;
  return id === null ? top : described;
}

const missing = (entity: Entity): string[] => entity.types.flatMap((type) => (NEEDS.get(type) ?? [])
  .filter((names) => !names.some((name) => given(entity.properties[name])))
  .map((names) => `the ${type} entity has no ${names.join(' or ')}`));

export const structuredDataValid: Check = {
  rule: 'structured-data-valid',
  judges: 'page',
  async run(page) {
    const data = readJsonLd(pageHtml(page), page.response.finalUrl);
    if (data.blocks === 0) return { status: 'skip', message: 'the page has no JSON-LD' };
    const [broken] = data.broken;
    if (broken !== undefined) {
      const more = data.broken.length === 1 ? '' : ` (${data.broken.length} blocks are broken)`;
      return { status: 'fail', message: `JSON-LD block ${broken.block} ${broken.reason}${more}` };
    }
    const [bare] = data.bare;
    if (bare !== undefined) return { status: 'warn', message: `JSON-LD block ${bare} has no @context or no @type` };
    const lacking = data.entities.filter(asked).flatMap(missing);
    if (lacking.length > 0) {
      const more = lacking.length === 1 ? '' : ` (${lacking.length} properties are missing)`;
      return { status: 'warn', message: `${lacking[0]!}${more}` };
    }
    const blocks = data.blocks === 1 ? 'block parses, and its' : 'blocks parse, and their';
    return { status: 'pass', message: `${data.blocks} JSON-LD ${blocks} entities have their basic properties` };
  },
};
