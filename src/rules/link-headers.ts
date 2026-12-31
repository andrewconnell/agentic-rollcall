import { cut, headerAsFound, homeHeaders, type Check, type Finding } from '../own/check.ts';
import { readLinkHeader, type HeaderLink } from '../own/link-header.ts';

// relations that name something an agent reads
const FOR_AGENTS = new Set([
  'api-catalog', 'service-desc', 'service-doc', 'service-meta', 'status', 'describedby', 'llms-txt', 'sitemap',
  'search', 'https://api.w.org/',
]);
// relations of what a browser loads for itself, icons among them
const LOADS = new Set([
  'preload', 'modulepreload', 'prefetch', 'prerender', 'preconnect', 'dns-prefetch', 'stylesheet', 'manifest',
  'icon', 'shortcut', 'apple-touch-icon', 'apple-touch-icon-precomposed', 'mask-icon',
]);
const ORDERS = new Set(['canonical', 'shortlink', 'next', 'prev', 'first', 'last', 'alternate', 'amphtml']);

const PROGRAM_TYPE = /json|xml|yaml|markdown|linkset|^text\/plain$/;
const PROGRAM_PATH = /\.(json|yaml|yml|xml|md|txt)$|^\/\.well-known\//i;

function isForAgents({ target, rels, type }: HeaderLink, base: string): boolean {
  if (rels.some((rel) => FOR_AGENTS.has(rel))) return true;
  // what a browser loads to show the page is not offered to anyone
  if (rels.some((rel) => LOADS.has(rel))) return false;
  if (PROGRAM_TYPE.test(type.split(';')[0]!.trim())) return true;
  const path = URL.parse(target, base)?.pathname;
  return path !== undefined && PROGRAM_PATH.test(path);
}

const loadsOrOrders = ({ rels }: HeaderLink): boolean =>
  rels.length > 0 && rels.every((rel) => LOADS.has(rel) || ORDERS.has(rel));

// the finding on the headers of one response
function judged(finalUrl: string, headers: Headers): Finding {
  const value = headers.get('link');
  if (value === null) return { status: 'fail', message: `${finalUrl} sends no Link header` };
  const links = readLinkHeader(value);
  const link = links.find((each) => isForAgents(each, finalUrl));
  if (link !== undefined) {
    const rel = link.rels.length === 0 ? 'no rel' : `rel="${cut(link.rels.join(' '))}"`;
    return { status: 'pass', message: `${finalUrl} sends a Link header with ${rel} to ${cut(link.target)}` };
  }
  const found = headerAsFound('link', value);
  return links.length > 0 && links.every(loadsOrOrders)
    ? { status: 'fail', message: `${finalUrl} has only links that load or order pages: ${found}` }
    : { status: 'warn', message: `${finalUrl} has no link for agents that can be told: ${found}` };
}

export const linkHeaders: Check = {
  rule: 'link-headers',
  judges: 'page',
  async run({ url, response }, ctx) {
    const own = judged(response.finalUrl, response.headers);
    if (own.status !== 'fail' || url === ctx.site) return own;
    // many sites add the header at their edge for the home page only
    const home = await homeHeaders(ctx);
    return judged(home.url, home.headers).status === 'pass'
      ? { status: 'warn', message: `${own.message}, but the home page ${home.url} has one` }
      : own;
  },
};
