import { isObject } from '../adapters/shared.ts';
import { sameHostname } from '../own/access.ts';
import { cut, homePage, type Check } from '../own/check.ts';
import { ARTICLE_TYPES, microdataTypes, nameOf, rdfaTypes, readJsonLd, type Entity } from '../own/json-ld.ts';

const IDENTITY = new Set([
  'WebSite', 'Organization', 'Corporation', 'LocalBusiness', 'NewsMediaOrganization', 'EducationalOrganization',
  'GovernmentOrganization', 'NGO', 'OnlineBusiness', 'OnlineStore', 'Store', 'ProfessionalService', 'Restaurant',
  'Person',
]);
// what only a business or an organization has, for the narrower types not listed
const CONTACT = ['address', 'telephone', 'contactPoint', 'logo'];

const identifies = ({ types, properties }: Entity): boolean => types.some((type) => IDENTITY.has(type))
  || 'name' in properties && CONTACT.some((key) => key in properties);

// what a page is made of or is about, whose name is not the site's
const PART = /Page$|^(?:WebPageElement|SiteNavigationElement|WP(?:Header|Footer|SideBar|AdBlock)|BreadcrumbList|ItemList|ListItem|ImageObject|SearchAction|ReadAction)$/;
const isPart = (types: string[]): boolean =>
  types.length > 0 && types.every((type) => PART.test(type) || ARTICLE_TYPES.has(type));

// whether an entity gives the home page as its address. An `@id` with a fragment
// is a name made from the address of the page, so that of a part says nothing.
function isAtHome({ types, id, properties }: Entity, home: URL): boolean {
  const isHome = (value: unknown): boolean => {
    const url = typeof value === 'string' ? URL.parse(value, home) : null;
    return url !== null && sameHostname(url.hostname, home.hostname) && url.search === ''
      && (url.pathname === '/' || url.pathname === home.pathname);
  };
  return [properties['url']].flat().some((value) => isHome(isObject(value) ? value['@id'] : value))
    || (id !== null && isHome(id) && !(isPart(types) && id.includes('#')));
}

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
        return { status: 'pass', message: `${url} names the site: the ${cut(type)} ${cut(name)}` };
      }
    }
    const named = data.entities.filter(({ top }) => top)
      .map((entity) => ({ entity, name: nameOf(entity.properties['name'], data) })).filter(({ name }) => name !== null);
    const says = ({ entity, name }: typeof named[number]): string => `the ${cut(entity.types[0] ?? 'entity')} ${cut(name!)}`;
    const atHome = named.find(({ entity }) => isAtHome(entity, new URL(url)));
    if (atHome !== undefined) return { status: 'pass', message: `${url} names the site: ${says(atHome)}` };
    const [nameless] = found;
    if (nameless !== undefined) {
      return { status: 'warn', message: `the ${cut(nameless.types[0] ?? 'entity')} that names the site on ${url} has no name` };
    }
    const other = named.find(({ entity }) => !isPart(entity.types));
    if (other !== undefined) {
      return { status: 'warn', message: `${says(other)} may name the site on ${url}, but its url is not the home page` };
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
