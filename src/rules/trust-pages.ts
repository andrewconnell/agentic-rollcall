// The pages that say who is behind a site. They are looked for among the links
// of the home page, then at the usual addresses. A page counts only for what it
// says itself, as many sites answer any address with their home page.
import type { HTMLElement } from 'node-html-parser';
import { sameHostname } from '../own/access.ts';
import {
  cut, elements, homePage, isHidden, isHtml, lengthOf, oneLine, pageText, parseHtml, reasonOf, requireAnswer,
  runs, tagOf, type Check, type SiteContext,
} from '../own/check.ts';
import { textOf } from '../own/labels.ts';
import { MISSING_PATH } from './missing-pages-return-404.ts';

interface Kind {
  name: string;
  path: string;              // asked when the home page links no such page
  enough: number;            // characters of text that make the page more than a title
  words: string[];
  generic?: string[];        // words that can name another page too, tried after the others
}

const KINDS: Kind[] = [
  {
    name: 'about', path: '/about', enough: 200,
    words: ['about', 'who we are', 'our story', 'über', 'ueber', 'à propos', 'a propos', 'qui sommes', 'sobre',
      'quiénes somos', 'quienes somos', 'chi siamo', 'over ons'],
    generic: ['company', 'team', 'impressum', 'imprint', 'mentions légales'],
  },
  {
    name: 'contact', path: '/contact', enough: 1,     // a form or an address is enough
    words: ['contact', 'get in touch', 'kontakt', 'nous contacter', 'contacto', 'contáctanos', 'contato', 'contatti'],
    generic: ['support', 'help'],
  },
  {
    name: 'privacy', path: '/privacy', enough: 200,
    words: ['privacy', 'data protection', 'datenschutz', 'confidentialité', 'politique de confidentialité',
      'privacidad', 'política de privacidad', 'aviso de privacidad', 'privacidade', 'política de privacidade', 'informativa sulla privacy',
      'privacybeleid'],
    generic: ['cookie', 'legal'],
  },
];

// the languages that the words above are of
const KNOWN = /^(en|de|fr|es|pt|it|nl)(?![a-z])/i;
const APART = new Set(['nav', 'header', 'footer']);

// what is in place of a missing page: the home page, or a section of it
type Found = { found: string } | { missing: string; instead?: 'home' | 'section' } | { unknown: unknown };

const TRIED = 4;           // links of one kind, asked until one is such a page
const LITTLE = 200;        // characters of text up to which a home page can be a shell for a script to fill
const EMPTY = 20;          // fewer is one, when it has a script

// what a page says, without what every page of a site repeats
const textOfPage = (root: HTMLElement): string =>
  oneLine(pageText(root, (element) => APART.has(tagOf(element)) || isHidden(element)));

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const lastSegment = ({ pathname }: URL): string => decoded(pathname.split('/').filter(Boolean).at(-1) ?? '');

const plain = (text: string): string => text.normalize('NFC').toLowerCase().replaceAll('\u00AD', '');

// how well a link's text or address names a kind: 0 is the word itself, 1 begins
// with it, 2 begins a longer word, as German compounds do; 3 to 5 are the same
// for a generic word, and null is no match
function matchOf({ words, generic = [] }: Kind, text: string): number | null {
  let best: number | null = null;
  for (const [index, word] of [...words, ...generic].entries()) {
    if (!text.startsWith(word)) continue;
    const rank = (text.length === word.length ? 0 : /^\p{L}/u.test(text.slice(word.length)) ? 2 : 1)
      + (index < words.length ? 0 : 3);
    best = Math.min(rank, best ?? rank);
  }
  return best;
}

interface Link { url: URL; text: string; segment: string; frame: boolean }   // in <footer> or <nav>

interface Section { text: string; name: string; hash: string }

// text of an address, as the words of a link are written
const asWords = (text: string): string => plain(text.replace(/[-_]/g, ' '));

// the links of the home page that lead to another page or to a part of this one, also those a menu hides
function linksOf(root: HTMLElement, base: URL): { pages: Link[]; sections: Section[]; direct: boolean } {
  const pages: Link[] = [];
  const sections: Section[] = [];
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
    const { hash } = url;
    url.hash = '';
    const here = url.href === base.href;
    if (here && hash === '') continue;
    // a link left open holds the next one, whose text is not its own
    const text = plain(textOf(element, { ends: (inner) => tagOf(inner) === 'a' }));
    if (here) {
      // `#/about` is how some scripts write the address of a page
      sections.push({ text, name: asWords(decoded(hash.replace(/^#[!/]*/, ''))), hash });
      continue;
    }
    const segment = asWords(lastSegment(url).replace(/\.[a-z0-9]{1,5}$/i, ''));
    pages.push({ url, text, segment, frame: framed.has(element) });
  }
  return { pages, sections, direct };
}

// the links that name a kind, the best first, and of the same those of the footer and the menus
function linksFor(kind: Kind, pages: Link[]): URL[] {
  const ranked = pages.flatMap((link) => {
    const ranks = [matchOf(kind, link.text), matchOf(kind, link.segment)].filter((rank) => rank !== null);
    return ranks.length === 0 ? [] : [{ url: link.url, rank: 2 * Math.min(...ranks) + (link.frame ? 0 : 1) }];
  });
  return [...new Map(ranked.sort((a, b) => a.rank - b.rank).map(({ url }) => [url.href, url])).values()]
    .slice(0, TRIED);
}

interface Home { url: URL; body: string; text: string; sections: Section[] }

async function ask(ctx: SiteContext, kind: Kind, url: string, home: Home): Promise<Found> {
  try {
    const response = await ctx.fetcher.get(url);
    requireAnswer(response);
    if (response.status !== 200) return { missing: `${url} answered ${response.status}` };
    if (response.truncated) throw new Error(`${url} is larger than 5 MB`);
    if (!isHtml(response)) return { missing: `${url} is not an HTML page` };
    const atHome: Found = { missing: `${url} shows the home page`, instead: 'home' };
    const final = new URL(response.finalUrl);
    final.hash = '';
    if (final.href === home.url.href || response.body === home.body) return atHome;
    const text = textOfPage(parseHtml(response.body));
    if (text === home.text) return atHome;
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
  const results: Found[] = [];
  for (const link of links) {
    // a page elsewhere is taken as it is: many sites share one policy
    if (link.origin !== base.origin) return { found: link.href };
    const result = await ask(ctx, kind, link.href, home);
    if ('found' in result) return result;
    results.push(result);
  }
  const usual = new URL(kind.path, base).href;
  if (!links.some(({ href }) => href === usual)) {
    const result = await askByAddress(ctx, kind, usual, home);
    if ('found' in result) return result;
    results.push(result);
  }
  const unknown = results.find((result) => 'unknown' in result);
  if (unknown !== undefined) return unknown;
  const section = home.sections.find(({ text, name }) => matchOf(kind, text) !== null || matchOf(kind, name) !== null);
  return section === undefined ? results[0]!
    : { missing: `the home page has only a section for it, ${cut(section.hash)}`, instead: 'section' };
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
    const { pages, sections, direct } = linksOf(root, base);
    const home: Home = { url: base, body: response.body, text: textOfPage(root), sections };
    const results = await Promise.all(KINDS.map(async (kind): Promise<[Kind, Found]> => {
      if (kind.name === 'contact' && direct) return [kind, { found: 'a mailto: or tel: link' }];
      return [kind, await askLinks(ctx, kind, linksFor(kind, pages), base, home)];
    }));

    const found: Array<[Kind, string]> = [];
    const missing: Array<[Kind, string]> = [];
    const instead: Array<'home' | 'section' | undefined> = [];
    let unknown: { reason: unknown } | null = null;
    for (const [kind, result] of results) {
      if ('found' in result) found.push([kind, result.found]);
      else if ('missing' in result) {
        missing.push([kind, result.missing]);
        instead.push(result.instead);
      } else unknown ??= { reason: result.unknown };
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
    if (instead.includes('section')) {
      return {
        status: 'warn',
        message: `the home page has only sections for some of the about, contact and privacy pages: ${why}`,
      };
    }
    // The links of a shell are not in its HTML, so nothing says that the pages
    // are missing. `server-rendered-content` reports the shell.
    const size = lengthOf(home.text);
    if (missing.length > 0 && (size < LITTLE && instead.every((each) => each === 'home')
      || size < EMPTY && elements(root).some(runs))) {
      return {
        status: 'warn', message: `the links of the home page cannot be read, as it is an almost empty shell; ${why}`,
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
