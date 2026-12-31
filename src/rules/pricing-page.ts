// A pricing page is recognized by what the home page calls its link, or found
// at a usual address. Only a site that shows that it sells something can do
// worse than a skip for having none.
import type { HTMLElement } from 'node-html-parser';
import {
  cut, homePage, isUnshown, oneLine, pageText, requireAnswer, isHtml, type Check, type SiteContext,
} from '../own/check.ts';
import {
  pageBeside, pageLinks, softMissing, textOfPage, type Home, type PageLink,
} from '../own/links.ts';
import { mayAsk } from '../own/local.ts';

const WORDS = [
  'pricing', 'prices', 'plans', 'our plans', 'preise', 'tarifs', 'precios', 'prezzi', 'preços', 'prijzen',
  '料金', '価格', '价格', '價格', '定价', '가격', '요금',
];
const PLANS = new Set(['plans', 'our plans']);    // words that can be about anything
const USUAL = ['/pricing', '/plans'];
const TRIED = 4;       // links, asked until one has a price

const SIGN = '(?:[$€£¥￥₹₩₽₺]|(?<!\\p{L})(?:zł|kr|USD|EUR|GBP|JPY|CNY|INR|CAD|AUD|CHF|BRL)(?!\\p{L}))';
// an amount with its currency beside it
const PRICE = new RegExp(`${SIGN}.{0,2}\\p{Nd}|\\p{Nd}.{0,2}${SIGN}|\\p{Nd}[万萬千]?\\s?[円元원]`, 'u');
const CART = /\/(cart|basket|checkout)(\.[a-z0-9]{1,5})?(\/|$)/i;

// 0 for the word itself, 1 for text that starts with it, null for neither
function matchOf(text: string): number | null {
  let best: number | null = null;
  for (const word of WORDS) {
    if (!text.startsWith(word)) continue;
    const rest = text.slice(word.length);
    if (rest === '') return 0;
    // a longer Latin word is another word
    if (/^\p{Script=Latin}/u.test(rest)) continue;
    if (PLANS.has(word) && !/^\s*(&|and(?!\p{L}))/u.test(rest)) continue;
    best = 1;
  }
  return best;
}

// the links of the home page that name prices, the best first
function pricingLinks(ctx: SiteContext, pages: PageLink[]): string[] {
  const ranked = pages.flatMap((link) => {
    const ranks = [matchOf(oneLine(link.text.replace(/[-_]/g, ' '))), matchOf(link.segment)]
      .filter((rank) => rank !== null);
    return ranks.length === 0 || mayAsk(ctx, link.url) === null
      ? [] : [{ url: link.url.href, rank: Math.min(...ranks) }];
  });
  return [...new Set(ranked.sort((a, b) => a.rank - b.rank).map(({ url }) => url))].slice(0, TRIED);
}

const statesPrices = (root: HTMLElement): boolean => PRICE.test(oneLine(pageText(root, isUnshown)));

interface Seen {
  priced: string | null;
  priceless: string | null;          // a pricing page without a price
  gone: string | null;               // why, for a link that answers 404 or 410
  other: string | null;              // why, for a link that leads to no page of prices
  unread: { error: unknown; linked: boolean } | null;
}

async function ask(ctx: SiteContext, home: Home, links: string[]): Promise<Seen> {
  const seen: Seen = { priced: null, priceless: null, gone: null, other: null, unread: null };
  const usual = USUAL.map((path) => new URL(path, home.url).href).filter((url) => !links.includes(url));
  for (const url of [...links, ...usual]) {
    const linked = links.includes(url);
    try {
      const page = await pageBeside(ctx, url, home);
      if ('missing' in page) {
        if (!linked) continue;
        if (page.status === 404 || page.status === 410) seen.gone ??= page.missing;
        else seen.other ??= page.missing;
        continue;
      }
      // a guessed address can be the page that a missing one shows
      if (!linked && page.text === await softMissing(ctx)) continue;
      if (statesPrices(page.root)) return { ...seen, priced: url };
      seen.priceless ??= url;
    } catch (error) {
      // the links come first, so one that could not be read is kept over a guess
      seen.unread ??= { error, linked };
    }
  }
  return seen;
}

export const pricingPage: Check = {
  rule: 'pricing-page',
  judges: 'site',
  async run(ctx) {
    const first = await ctx.fetcher.get(ctx.site);
    requireAnswer(first);
    if (first.status < 400 && !isHtml(first)) return { status: 'skip', message: `${ctx.site} is not a web page` };
    const { url, response, root } = await homePage(ctx);
    const base = new URL(url);
    const { pages } = pageLinks(root, base);
    const home: Home = { url: base, body: response.body, text: textOfPage(root) };
    const { priced, priceless, gone, other, unread } = await ask(ctx, home, pricingLinks(ctx, pages));

    if (priced !== null) return { status: 'pass', message: `${cut(priced)} states prices` };
    if (unread?.linked === true) throw unread.error;
    if (priceless !== null) {
      return { status: 'warn', message: `${cut(priceless)} has no amount with a currency in its text` };
    }
    if (unread !== null) throw unread.error;
    if (gone !== null) return { status: 'fail', message: `the home page links to a pricing page, but ${cut(gone)}` };
    if (other !== null) return { status: 'warn', message: `the home page links to a pricing page, but ${cut(other)}` };
    const cart = pages.find((link) => CART.test(link.url.pathname));
    if (cart !== undefined) {
      return { status: 'warn', message: `no pricing page was found, and the home page links to ${cut(cart.url.href)}` };
    }
    return { status: 'skip', message: 'no pricing page, and no sign that the site sells something' };
  },
};
