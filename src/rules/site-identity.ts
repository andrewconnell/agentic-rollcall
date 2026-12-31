import { cut, homePage, type Check } from '../own/check.ts';
import { microdataTypes, nameOf, rdfaTypes, readJsonLd, type Entity } from '../own/json-ld.ts';

const IDENTITY = new Set([
  'WebSite', 'Organization', 'Corporation', 'LocalBusiness', 'NewsMediaOrganization', 'EducationalOrganization',
  'GovernmentOrganization', 'NGO', 'OnlineBusiness', 'OnlineStore', 'Store', 'ProfessionalService', 'Restaurant',
  'Person',
]);
// what only a business or an organization has, for the narrower types not listed
const CONTACT = ['address', 'telephone', 'contactPoint', 'logo'];

const identifies = ({ types, properties }: Entity): boolean => types.some((type) => IDENTITY.has(type))
  || 'name' in properties && CONTACT.some((key) => key in properties);

// which of them a message names first: the site or an organization, then another
// business, then a person, who is often only the author of a post
function rank({ types }: Entity): number {
  if (types.some((type) => type !== 'Person' && IDENTITY.has(type))) return 0;
  return types.includes('Person') ? 2 : 1;
}

export const siteIdentity: Check = {
  rule: 'site-identity',
  judges: 'site',
  async run(ctx) {
    const { url, root } = await homePage(ctx);
    const { origin } = new URL(url);
    if (origin !== new URL(ctx.site).origin) return { status: 'skip', message: `${ctx.site} redirects to ${origin}` };
    const data = readJsonLd(root, url);
    const found = data.entities.filter(identifies).sort((a, b) => rank(a) - rank(b));
    for (const { types, properties } of found) {
      const name = nameOf(properties['name'], data);
      if (name !== null) {
        const type = types.find((each) => each !== 'Person' && IDENTITY.has(each)) ?? types[0] ?? 'entity';
        return { status: 'pass', message: `${url} names the site: the ${type} ${cut(name)}` };
      }
    }
    const [nameless] = found;
    if (nameless !== undefined) {
      return { status: 'warn', message: `the ${nameless.types[0] ?? 'entity'} that names the site on ${url} has no name` };
    }
    if ([...microdataTypes(root), ...rdfaTypes(root)].some((type) => IDENTITY.has(type))) {
      return { status: 'warn', message: `${url} identifies the site in microdata or RDFa, not in JSON-LD` };
    }
    // the broken block may name the site
    return data.broken.length > 0
      ? { status: 'warn', message: `no identity was read from ${url}; fix structured-data-valid first, as a block is broken` }
      : { status: 'fail', message: `${url} has no structured data that names the site or its organization` };
  },
};
