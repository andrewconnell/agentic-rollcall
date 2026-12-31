// What a page tells search engines: its robots directives and the address that
// it names as its own.
import { cut, elements, pageHtml, tagOf, wordsOf, type Page } from './check.ts';

// the meta tags for every crawler, and for one that search depends on
const NAMES = new Set(['robots', 'googlebot', 'googlebot-news', 'bingbot']);

/** One place that gives directives: `value` as served, `names` what it lists, without the crawler it is for. */
export interface Directives { place: string; value: string; names: string[] }

const directives = (place: string, value: string): Directives => ({
  place,
  value,
  // these two directives have a colon of their own
  names: value.split(',').map((part) => part.trim().toLowerCase().replace(/^(?!max-|unavailable_after)[^:]*:\s*/, '')),
});

/** The robots meta elements of the page in document order, then its `X-Robots-Tag` header. */
export function robotsDirectives(page: Page): Directives[] {
  const found = elements(pageHtml(page)).filter((element) => tagOf(element) === 'meta').flatMap((element) => {
    const name = element.getAttribute('name')?.toLowerCase() ?? '';
    return NAMES.has(name) ? [directives(`<meta name="${name}">`, element.getAttribute('content') ?? '')] : [];
  });
  const header = page.response.headers.get('x-robots-tag');
  return header === null ? found : [...found, directives('X-Robots-Tag', header)];
}

// One key for every way to write the address of a page. A site often answers with and without
// `www.`, and on both schemes, and its canonical links name one of them.
function addressKey({ hostname, port, pathname, search }: URL): string {
  return `${hostname.replace(/^www\./, '')}:${port}${pathname.replace(/\/$/, '')}${search}`
    .replace(/%[0-9a-f]{2}/gi, (code) => code.toUpperCase());
}

const sameUrl = (a: URL, b: URL): boolean => addressKey(a) === addressKey(b);

/** Why search engines should not list this address, or null when nothing says so. */
export function notIndexable(page: Page): string | null {
  const barred = robotsDirectives(page).find(({ names }) => names.some((name) => name === 'noindex' || name === 'none'));
  if (barred !== undefined) return `${barred.place} says ${cut(barred.value)}`;
  const link = elements(pageHtml(page)).find((element) => tagOf(element) === 'link'
    && wordsOf(element, 'rel').some((word) => word.toLowerCase() === 'canonical')
    && (element.getAttribute('href') ?? '').trim() !== '');
  if (link === undefined) return null;
  const { finalUrl } = page.response;
  const canonical = URL.parse(link.getAttribute('href')!.trim(), finalUrl);
  return canonical === null || sameUrl(canonical, new URL(finalUrl))
    ? null : `it names ${cut(canonical.href)} as its canonical address`;
}
