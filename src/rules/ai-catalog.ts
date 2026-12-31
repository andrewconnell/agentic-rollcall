// A catalog counts as linked when anything on the home page or in llms.txt
// leads to it: an agent that starts there finds it.
import { aiCatalog, type AiCatalog } from '../own/agent-files.ts';
import { homeIfPage, type Check, type SiteContext } from '../own/check.ts';
import { homeRelLinks, pageLinks, webAddresses } from '../own/links.ts';
import { markdownLinks } from '../own/markdown.ts';
import { readLlmsTxt } from './llms-txt.ts';

const NAMED = 2;       // entries with a fault, named in the message

// an address as two links to one file can differ: the scheme, `www.` and a closing slash
const keyOf = (address: string): string => {
  const { host, pathname, search } = new URL(address);
  return `${host.replace(/^www\./, '')}${pathname.replace(/\/$/, '')}${search}`;
};

async function homeAddresses(ctx: SiteContext): Promise<string[]> {
  const home = await homeIfPage(ctx);
  return [
    ...(await homeRelLinks(ctx)).filter(({ rels }) => rels.includes('ai-catalog')).map(({ url }) => url),
    ...(home === null ? [] : pageLinks(home.root, new URL(home.url)).pages.map(({ url }) => url.href)),
  ];
}

async function llmsAddresses(ctx: SiteContext): Promise<string[]> {
  const { finalUrl, body, why } = await readLlmsTxt(ctx);
  return why === null ? webAddresses(markdownLinks(body), finalUrl) : [];
}

// whether something leads to the file, or the reason that this cannot be told
async function linkTo(ctx: SiteContext, { url, finalUrl }: AiCatalog): Promise<boolean | { unread: unknown }> {
  const file = new Set([keyOf(url), keyOf(finalUrl)]);
  const read = await Promise.allSettled([homeAddresses(ctx), llmsAddresses(ctx)]);
  if (read.some((each) => each.status === 'fulfilled' && each.value.some((address) => file.has(keyOf(address))))) {
    return true;
  }
  const failed = read.find((each) => each.status === 'rejected');
  return failed === undefined ? false : { unread: failed.reason };
}

function entryFaults({ entries }: AiCatalog): string[] {
  const faulty = entries.flatMap(({ fault }, index) => (fault === null ? [] : [`entry ${index + 1} ${fault}`]));
  const more = faulty.length - NAMED;
  return more > 0 ? [...faulty.slice(0, NAMED), `${more} more entries have faults`] : faulty;
}

export const aiCatalogCheck: Check = {
  rule: 'ai-catalog',
  judges: 'site',
  async run(ctx) {
    const catalog = await aiCatalog(ctx);
    if ('none' in catalog) return { status: 'fail', message: `no AI catalog: ${catalog.none}` };
    const { url, wellKnown, entries } = catalog;
    const faults = [...catalog.faults, ...entryFaults(catalog)];
    if (entries.length === 0) faults.push('it has no entry');
    if (!wellKnown) faults.push('it is not at /.well-known/ai-catalog.json');
    const linked = await linkTo(ctx, catalog);
    if (linked === false) faults.push('nothing on the home page or in llms.txt leads to it');
    if (faults.length > 0) return { status: 'warn', message: `${url}: ${faults.join('; ')}` };
    if (typeof linked === 'object') throw linked.unread;
    return { status: 'pass', message: `${url} lists ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}` };
  },
};
