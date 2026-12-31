// The pages that say who is behind a site. They are looked for among the links
// of the home page, then at the usual addresses. A page counts only for what it
// says itself, as many sites answer any address with their home page.
import type { HTMLElement } from 'node-html-parser';
import { sameHostname } from '../own/access.ts';
import {
  cut, elements, homePage, isHidden, isHtml, lengthOf, oneLine, pageText, parseHtml, reasonOf, requireAnswer,
  tagOf, type Check, type SiteContext,
} from '../own/check.ts';
import { textOf } from '../own/labels.ts';
import { MISSING_PATH } from './missing-pages-return-404.ts';

interface Kind {
  name: string;
  path: string;              // asked when the home page links no such page
  enough: number;            // characters of text that make the page more than a title
  words: string[];
}

const KINDS: Kind[] = [
  {
    name: 'about', path: '/about', enough: 200,
    words: ['about', 'who we are', 'our story', 'company', 'team', 'über', 'ueber', 'impressum', 'imprint', 'à propos',
      'a propos', 'qui sommes', 'mentions légales', 'sobre', 'quiénes somos', 'quienes somos', 'chi siamo', 'over ons'],
  },
  {
    name: 'contact', path: '/contact', enough: 1,     // a form or an address is enough
    words: ['contact', 'get in touch', 'kontakt', 'nous contacter', 'contacto', 'contáctanos', 'contato', 'contatti',
      'support', 'help'],
  },
  {
    name: 'privacy', path: '/privacy', enough: 200,
    words: ['privacy', 'data protection', 'datenschutz', 'confidentialité', 'politique de confidentialité',
      'privacidad', 'política de privacidad', 'aviso de privacidad', 'cookie', 'privacidade', 'política de privacidade', 'informativa sulla privacy',
      'privacybeleid', 'legal'],
  },
];

// the languages that the words above are of
const KNOWN = /^(en|de|fr|es|pt|it|nl)(?![a-z])/i;
const APART = new Set(['nav', 'header', 'footer']);

// `refused` marks an address that answered other than 200
type Found = { found: string } | { missing: string; refused?: true } | { unknown: unknown };

const TRIED = 3;           // links of one kind that rank the same, asked until one answers 200

// what a page says, without what every page of a site repeats
const textOfPage = (root: HTMLElement): string =>
  oneLine(pageText(root, (element) => APART.has(tagOf(element)) || isHidden(element)));

function lastSegment({ pathname }: URL): string {
  const segment = pathname.split('/').filter(Boolean).at(-1) ?? '';
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

const plain = (text: string): string => text.normalize('NFC').toLowerCase().replaceAll('\u00AD', '');

// how well a link's text or address names a kind: 0 is the word itself, 1 begins
// with it, 2 begins a longer word, as German compounds do; null is no match
function matchOf({ words }: Kind, text: string): number | null {
  let best: number | null = null;
  for (const word of words) {
    if (!text.startsWith(word)) continue;
    const rank = text.length === word.length ? 0 : /^\p{L}/u.test(text.slice(word.length)) ? 2 : 1;
    best = Math.min(rank, best ?? rank);
  }
  return best;
}

interface Link { url: URL; text: string; segment: string; frame: boolean }   // in <footer> or <nav>

// the links of the home page that lead to another page, also those a menu hides
function linksOf(root: HTMLElement, base: URL): { pages: Link[]; direct: boolean } {
  const pages: Link[] = [];
  let direct = false;                       // a mailto: or tel: link
  const all = elements(root);
  const framed = new Set<HTMLElement>();
  for (const element of all) {
    if (!['footer', 'nav'].includes(tagOf(element)) || framed.has(element)) continue;
    for (const under of elements(element)) framed.add(under);
  }
  for (const element of all) {
    const href = element.getAttribute('href')?.trim();
    if (tagOf(element) !== 'a' || href === undefined) continue;
    const url = URL.parse(href, base);
    if (url === null) continue;
    if (url.protocol === 'mailto:' || url.protocol === 'tel:') direct = true;
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
    url.hash = '';
    if (url.href === base.href) continue;
    // a link left open holds the next one, whose text is not its own
    const text = plain(textOf(element, { ends: (inner) => tagOf(inner) === 'a' }));
    const segment = plain(lastSegment(url).replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[-_]/g, ' '));
    pages.push({ url, text, segment, frame: framed.has(element) });
  }
  return { pages, direct };
}

// the links that name a kind best, those of the footer and the menus first
function linksFor(kind: Kind, pages: Link[]): URL[] {
  const ranked = pages.flatMap((link) => {
    const ranks = [matchOf(kind, link.text), matchOf(kind, link.segment)].filter((rank) => rank !== null);
    return ranks.length === 0 ? [] : [{ url: link.url, rank: 2 * Math.min(...ranks) + (link.frame ? 0 : 1) }];
  });
  const best = ranked.reduce((least, { rank }) => Math.min(least, rank), Infinity);
  return [...new Map(ranked.filter(({ rank }) => rank === best).map(({ url }) => [url.href, url])).values()]
    .slice(0, TRIED);
}

interface Home { url: URL; body: string; text: string }

async function ask(ctx: SiteContext, kind: Kind, url: string, home: Home): Promise<Found> {
  try {
    const response = await ctx.fetcher.get(url);
    requireAnswer(response);
    if (response.status !== 200) return { missing: `${url} answered ${response.status}`, refused: true };
    if (response.truncated) throw new Error(`${url} is larger than 5 MB`);
    if (!isHtml(response)) return { missing: `${url} is not an HTML page` };
    const atHome = { missing: `${url} shows the home page` };
    const final = new URL(response.finalUrl);
    final.hash = '';
    if (final.href === home.url.href || response.body === home.body) return atHome;
    const text = textOfPage(parseHtml(response.body));
    if (text !== '' && text === home.text) return atHome;
    return lengthOf(text) >= kind.enough ? { found: url } : { missing: `${url} has too little text` };
  } catch (error) {
    return { unknown: error };
  }
}

// what an address that no site has shows with a 200, or null
async function softMissing(ctx: SiteContext): Promise<string | null> {
  try {
    const response = await ctx.fetcher.get(new URL(MISSING_PATH, ctx.site).href);
    return response.status === 200 && isHtml(response) ? textOfPage(parseHtml(response.body)) : null;
  } catch {
    return null;                    // nothing to compare with
  }
}

// a page that no link led to
async function askByAddress(ctx: SiteContext, kind: Kind, url: string, home: Home): Promise<Found> {
  const result = await ask(ctx, kind, url, home);
  if (!('found' in result)) return result;
  const missing = await softMissing(ctx);
  // kept by the fetcher, so this asks nothing again
  return missing !== null && textOfPage(parseHtml((await ctx.fetcher.get(url)).body)) === missing
    ? { missing: `${url} shows the same as an address that does not exist` } : result;
}

async function askLinks(ctx: SiteContext, kind: Kind, links: URL[], base: URL, home: Home): Promise<Found> {
  let first: Found | null = null;
  for (const link of links) {
    // a page elsewhere is taken as it is: many sites share one policy
    if (link.origin !== base.origin) return { found: link.href };
    const result = await ask(ctx, kind, link.href, home);
    if (!('refused' in result)) return result;
    first ??= result;
  }
  return first ?? askByAddress(ctx, kind, new URL(kind.path, base).href, home);
}

const named = (entries: Array<[Kind, string]>): string =>
  entries.map(([kind, what]) => `${kind.name} (${cut(what)})`).join(', ');

export const trustPages: Check = {
  rule: 'trust-pages',
  judges: 'site',
  async run(ctx) {
    const { url, response, root } = await homePage(ctx);
    const base = new URL(url);
    if (!sameHostname(base.hostname, new URL(ctx.site).hostname)) {
      return { status: 'skip', message: `${ctx.site} redirects to ${base.origin}` };
    }
    const home: Home = { url: base, body: response.body, text: textOfPage(root) };
    const { pages, direct } = linksOf(root, base);
    const results = await Promise.all(KINDS.map(async (kind): Promise<[Kind, Found]> => {
      if (kind.name === 'contact' && direct) return [kind, { found: 'a mailto: or tel: link' }];
      return [kind, await askLinks(ctx, kind, linksFor(kind, pages), base, home)];
    }));

    const found: Array<[Kind, string]> = [];
    const missing: Array<[Kind, string]> = [];
    let unknown: { reason: unknown } | null = null;
    for (const [kind, result] of results) {
      if ('found' in result) found.push([kind, result.found]);
      else if ('missing' in result) missing.push([kind, result.missing]);
      else unknown ??= { reason: result.unknown };
    }
    const why = missing.map(([, reason]) => cut(reason)).join('; ');
    const lang = elements(root).find((element) => tagOf(element) === 'html')?.getAttribute('lang')?.trim() ?? '';
    const unread = lang !== '' && !KNOWN.test(lang);
    // a page that was not read cannot undo this warning
    if (missing.length > 0 && found.length > 0) {
      return {
        status: 'warn',
        message: `found ${named(found)}; missing or short: ${named(missing)}`,
      };
    }
    if (missing.length > 0 && unread) {
      return {
        status: 'warn',
        message: 'none of the about, contact and privacy pages was found, and the check does not know the language '
          + `"${cut(lang)}": ${why}`,
      };
    }
    if (unknown !== null) throw new Error(reasonOf(unknown.reason), { cause: unknown.reason });
    if (found.length === KINDS.length) return { status: 'pass', message: `found ${named(found)}` };
    return { status: 'fail', message: `none of the about, contact and privacy pages was found with content: ${why}` };
  },
};
