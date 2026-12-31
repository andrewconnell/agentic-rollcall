// The links of a page and of its `Link` header, and what checks do with a list
// of links: read the addresses, and test a part of them.
import type { HTMLElement } from 'node-html-parser';
import { elements, tagOf, wordsOf } from './check.ts';
import type { Fetched } from './fetcher.ts';
import { textOf } from './labels.ts';
import { readLinkHeader } from './link-header.ts';

/** The http(s) addresses of a list, resolved against `base`, without their fragment and without repeats. */
export function webAddresses(addresses: string[], base: string): string[] {
  const found = addresses.flatMap((address) => {
    const url = URL.parse(address, base);
    if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:')) return [];
    url.hash = '';
    return [url.href];
  });
  return [...new Set(found)];
}

/** At most `limit` of the items, evenly spread over the list and the same on every run. */
export const evenly = <T>(items: T[], limit: number): T[] => (items.length <= limit
  ? items : Array.from({ length: limit }, (_, index) => items[Math.floor((index * items.length) / limit)]!));

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const lastSegment = ({ pathname }: URL): string => decoded(pathname.split('/').filter(Boolean).at(-1) ?? '');

const plain = (text: string): string => text.normalize('NFC').toLowerCase().replaceAll('\u00AD', '');

export interface PageLink {
  url: URL;                        // without its fragment
  text: string;
  segment: string;                 // the last of its path, as words
  frame: boolean;                  // in <footer> or <nav>
}

/** A part of the page that one of its links leads to. */
export interface Section { text: string; name: string; hash: string }

// text of an address, as the words of a link are written
const asWords = (text: string): string => plain(text.replace(/[-_]/g, ' '));

/**
 * The links of the home page that lead to another page or to a part of this one, also those a menu
 * hides, with text and names in lower case. `direct` tells of a mailto: or tel: link.
 */
export function pageLinks(root: HTMLElement, base: URL): { pages: PageLink[]; sections: Section[]; direct: boolean } {
  const pages: PageLink[] = [];
  const sections: Section[] = [];
  let direct = false;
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

export interface RelLink { url: string; rels: string[]; type: string }   // rels and type in lower case

function relLink(target: string, base: string, rels: string[], type: string): RelLink[] {
  const url = URL.parse(target, base);
  return url === null ? [] : [{ url: url.href, rels, type }];
}

/** The links of a `Link` header's value whose target is a URL, resolved against `base`. */
export const headerLinks = (value: string, base: string): RelLink[] =>
  readLinkHeader(value).flatMap(({ target, rels, type }) => relLink(target, base, rels, type));

/** What the home page links to by relation: its `Link` header first, then its `<link>` elements. */
export function relLinks({ url, response, root }: { url: string; response: Fetched; root: HTMLElement }): RelLink[] {
  const inPage = elements(root).filter((element) => tagOf(element) === 'link').flatMap((element) => {
    const href = element.getAttribute('href')?.trim() ?? '';
    const type = element.getAttribute('type')?.trim().toLowerCase() ?? '';
    return href === '' ? [] : relLink(href, url, wordsOf(element, 'rel').map((rel) => rel.toLowerCase()), type);
  });
  return [...headerLinks(response.headers.get('link') ?? '', url), ...inPage];
}

/** An address without its fragment and closing slash, to compare two of them. */
export const plainAddress = (address: string): string => address.replace(/#.*$/, '').replace(/\/$/, '');
