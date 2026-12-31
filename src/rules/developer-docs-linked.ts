// The rule asks for a way to the documentation, not for documentation: whether
// a site should have any cannot be seen from outside.
import { sameHostname } from '../own/access.ts';
import type { HTMLElement } from 'node-html-parser';
import { cut, elements, homePage, isHidden, runs, tagOf, type Check, type SiteContext } from '../own/check.ts';
import {
  docsAddress, docsLinks, docsPlatform, docsSign, namesDocs, ownSite, type DocsLink,
} from '../own/developer.ts';

const ASKED = 3;                        // links that are asked, the best first
const GONE = new Set([404, 410]);

// a link whose address and text both say so comes first, then one by its address
const rank = ({ url, text }: DocsLink): number => (docsAddress(url) ? 2 : 0) + (namesDocs(text) ? 1 : 0);

// the first of the best links that leads to a page, with what it answered
async function working(ctx: SiteContext, links: DocsLink[]): Promise<string | null> {
  const best = [...new Set([...links].sort((a, b) => rank(b) - rank(a)).map(({ url }) => url.href))];
  for (const url of best.slice(0, ASKED)) {
    try {
      const { status } = await ctx.fetcher.get(url, { body: false });
      if (!GONE.has(status)) return `${cut(url)}, which answered ${status}`;
    } catch {
      return `${cut(url)}, which could not be asked`;   // the link is there and can be seen
    }
  }
  return null;
}

// an address without its fragment and closing slash, to compare two of them
const plain = (address: string): string => address.replace(/#.*$/, '').replace(/\/$/, '');

// where the visible links of the home page lead
function visibleLinks(root: HTMLElement, base: URL): string[] {
  return elements(root, isHidden).flatMap((element) => {
    const url = tagOf(element) === 'a' ? URL.parse(element.getAttribute('href')?.trim() ?? '', base) : null;
    if (url === null) return [];
    url.hash = '';
    return plain(url.href) === plain(base.href) ? [] : [url.href];
  });
}

// A link can say nothing of documentation and redirect to it. Only the pages of
// the run are asked, which the run requests anyway.
async function redirected(ctx: SiteContext, links: string[], base: URL): Promise<string | null> {
  const pages = new Set(ctx.pages);
  for (const url of new Set(links.filter((link) => pages.has(link)))) {
    try {
      const { status, finalUrl } = await ctx.fetcher.get(url);
      const end = new URL(finalUrl);
      if (!GONE.has(status) && finalUrl !== url && docsAddress(end) && ownSite(end.hostname, base.hostname)) {
        return `${cut(url)}, which redirects to ${cut(finalUrl)}`;
      }
    } catch {
      // the page's own checks report it
    }
  }
  return null;
}

export const developerDocsLinked: Check = {
  rule: 'developer-docs-linked',
  judges: 'site',
  async run(ctx) {
    const { url, root } = await homePage(ctx);
    const base = new URL(url);
    if (!sameHostname(base.hostname, new URL(ctx.site).hostname)) {
      return { status: 'skip', message: `${ctx.site} redirects to ${base.origin}` };
    }
    if (docsPlatform(root) !== null || docsAddress(new URL('/', base))) {
      return { status: 'pass', message: `${url} is developer documentation itself` };
    }
    const links = docsLinks(root, base);
    const visible = await working(ctx, links.filter((link) => !link.hidden));
    if (visible !== null) return { status: 'pass', message: `${url} links to ${visible}` };
    const shown = visibleLinks(root, base);
    const through = await redirected(ctx, shown, base);
    if (through !== null) return { status: 'pass', message: `${url} links to ${through}` };
    const hidden = await working(ctx, links.filter((link) => link.hidden));
    if (hidden !== null) return { status: 'warn', message: `only a hidden link of ${url} leads to ${hidden}` };

    const found = await docsSign(ctx);
    if (found === null) {
      const none = links.length === 0 ? 'links to none' : 'has no link to documentation that works';
      return { status: 'skip', message: `no developer documentation was found, and ${url} ${none}` };
    }
    if (shown.some((link) => plain(link) === plain(found))) {
      return { status: 'pass', message: `${url} links to ${cut(found)}, which is developer documentation` };
    }
    const all = elements(root);
    if (!all.some((element) => tagOf(element) === 'a' && element.hasAttribute('href')) && all.some(runs)) {
      return {
        status: 'warn',
        message: `${cut(found)} is developer documentation, and the HTML of ${url} has no link at all, only scripts`,
      };
    }
    return {
      status: 'fail',
      message: `${cut(found)} is developer documentation, and no visible link of ${url} leads there`,
    };
  },
};
