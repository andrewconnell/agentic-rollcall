// The signs of developer documentation. No standard says what it is, so a page
// is taken for it only when two signs agree, and a site that shows none is left
// alone: a restaurant has no SDK.
import { TextNode, type HTMLElement } from 'node-html-parser';
import { sameHostname } from './access.ts';
import {
  cut, elements, homePage, isHidden, isHtml, lengthOf, parseHtml, reasonOf, requireAnswer, tagOf, visibleText,
  wordsOf, type Page, type SiteContext,
} from './check.ts';
import { docsStrength, isLanguage, namesDeveloperDocs, registrable, subdomainsOf } from './docs-address.ts';
import { NotReadError, readAddress } from './files.ts';
import { readJsonLd } from './json-ld.ts';
import { textOf } from './labels.ts';

const DOWNLOAD = /\.(pdf|docx?|zip)$/i;           // `/docs/` is also a common folder for these
const STORED = 'docs.google.com';                 // where anyone keeps office documents

// parts of an address under which a site lists or dates what it writes
const NEVER = new Set([
  'tag', 'tags', 'category', 'categories', 'topic', 'topics', 'author', 'authors', 'archive', 'archives', 'blog',
  'news', 'posts', 'post', 'articles',
]);

const segmentsOf = ({ pathname }: URL): string[] => pathname.toLowerCase().split('/').filter((each) => each !== '');

/** True for an address of a post or a list of posts, whose code says nothing about the site's product. */
export const postAddress = (url: URL): boolean => segmentsOf(url).some((segment) => NEVER.has(segment));

export function docsAddress(url: URL): boolean {
  if (url.hostname === STORED || DOWNLOAD.test(url.pathname) || postAddress(url)) return false;
  // deeper down, such a word is the name of a subject
  const segments = segmentsOf(url);
  const from = isLanguage(segments[0] ?? '') ? 1 : 0;
  return segments.slice(from, from + 2).some(namesDeveloperDocs) || subdomainsOf(url.hostname).some(namesDeveloperDocs);
}

/** True for the site's host, and for a host under the same registrable domain: documentation elsewhere is not its own. */
export const ownSite = (hostname: string, site: string): boolean => registrable(hostname) === registrable(site);

const PLATFORMS = /^(docusaurus|mkdocs|sphinx|mintlify|gitbook|vitepress|vuepress|starlight|antora|docfx|readme)/i;

/** The page's generator, when it is one that only builds documentation. */
export function docsPlatform(root: HTMLElement): string | null {
  for (const element of elements(root)) {
    if (tagOf(element) !== 'meta' || element.getAttribute('name')?.toLowerCase() !== 'generator') continue;
    const generator = (element.getAttribute('content') ?? '').trim();
    if (PLATFORMS.test(generator)) return generator;
  }
  return null;
}

const SHORT = 40;          // characters of a link's text, so that the title of a post does not count
const WORDS = new Set([
  'docs', 'documentation', 'developer', 'developers', 'api', 'apis', 'dokumentation', 'entwickler', 'documentación',
  'desarrolladores', 'documentação', 'desenvolvedores', 'documentazione', 'sviluppatori', 'documentatie',
  'ontwikkelaars', 'développeurs', 'документация', 'разработчикам',
]);
const UNSPACED = /ドキュメント|開発者|文档|文檔|开发者|開發者|문서|개발자/;

/** True for the text of a link that names documentation. */
export function namesDocs(text: string): boolean {
  if (lengthOf(text) > SHORT) return false;
  const lower = text.normalize('NFC').toLowerCase();
  return UNSPACED.test(lower) || lower.split(/[^\p{L}\p{M}]+/u).some((word) => WORDS.has(word));
}

/** A link's own text: one that is left open holds the next, whose text is not its own. */
export const linkText = (element: HTMLElement): string => textOf(element, { ends: (inner) => tagOf(inner) === 'a' });

export interface DocsLink { url: URL; text: string; hidden: boolean }   // hidden: under an element that isHidden names

/** The links of a page to the site's own documentation, by their address or their text. */
export function docsLinks(root: HTMLElement, base: URL): DocsLink[] {
  const shown = new Set(elements(root, isHidden));
  const here = new URL(base);
  here.hash = '';
  return elements(root).flatMap((element) => {
    const href = tagOf(element) === 'a' ? element.getAttribute('href')?.trim() : undefined;
    const url = href === undefined ? null : URL.parse(href, base);
    if (url === null || (url.protocol !== 'http:' && url.protocol !== 'https:') || !ownSite(url.hostname, base.hostname)) return [];
    url.hash = '';
    if (url.href === here.href) return [];
    const text = linkText(element);
    return docsAddress(url) || namesDocs(text) ? [{ url, text, hidden: !shown.has(element) }] : [];
  });
}

const LANGUAGE_CLASS = /^(language-|lang-|highlight-|brush:)/i;
const LANGUAGE_ATTRIBUTES = ['language', 'data-language', 'data-lang', 'data-code-lang'];
const HIGHLIGHTERS = ['hljs', 'sourceCode'];      // name the language in a second class

const namesLanguage = (element: HTMLElement): boolean =>
  wordsOf(element, 'class').some((word) => LANGUAGE_CLASS.test(word))
  || LANGUAGE_ATTRIBUTES.some((name) => (element.getAttribute(name) ?? '').trim() !== '');

function highlighted(element: HTMLElement): boolean {
  const classes = wordsOf(element, 'class');
  return classes.length > 1 && HIGHLIGHTERS.some((name) => classes.includes(name));
}

export interface CodeBlock { text: string; lines: number; named: boolean }   // named: says its language

/** The outermost `<pre>` elements that `skips` leaves, each with whether it or its surroundings name a language. */
export function codeBlocks(root: HTMLElement, skips: (element: HTMLElement) => boolean = isHidden): CodeBlock[] {
  const found: CodeBlock[] = [];
  // what an element's parents say goes down with the walk, so that each is read once
  const left = [{ element: root, named: false, highlights: false }];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    for (const node of next.element.childNodes) {
      if (node instanceof TextNode) continue;
      const child = node as HTMLElement;
      const tag = tagOf(child);
      if (tag === 'template' || tag === 'noscript' || skips(child)) continue;
      // the page's own language is often a class of <html> or <body>
      const named = next.named || (tag !== 'html' && tag !== 'body' && namesLanguage(child));
      if (tag !== 'pre') {
        left.push({ element: child, named, highlights: highlighted(child) });
        continue;
      }
      const text = visibleText(child, { skips, standsFor: (each) => (tagOf(each) === 'br' ? '\n' : undefined) }).trim();
      found.push({
        text,
        lines: text.split('\n').length,
        named: named || highlighted(child) || next.highlights || elements(child, skips)
          .some((inner) => namesLanguage(inner) || (tagOf(inner) === 'code' && highlighted(inner))),
      });
    }
  }
  return found;
}

const TYPES = new Set(['TechArticle', 'APIReference']);

const inMenu = (element: HTMLElement): boolean => isHidden(element) || tagOf(element) === 'nav';
const showsCode = (html: HTMLElement): boolean => codeBlocks(html, inMenu).some(({ text }) => text !== '');

/** Why a page is developer documentation, or null when fewer than two signs say so. */
export function docsPage({ response, html }: Page): string | null {
  const url = new URL(response.finalUrl);
  if (html === null || postAddress(url)) return null;
  const address = docsAddress(url);
  const platform = docsPlatform(html);
  if (!address && platform === null) return null;
  const first = address ? 'its address' : `its generator ${cut(platform!)}`;
  if (address && platform !== null) return `${first} and its generator ${cut(platform)}`;
  if (showsCode(html)) return `${first} and a code block`;
  return readJsonLd(html, url.href).entities.some(({ types }) => types.some((type) => TYPES.has(type)))
    ? `${first} and its structured data` : null;
}

/** True for an address that names documentation of any kind, at any depth. */
export const mayBeDocsAddress = (url: URL): boolean =>
  !DOWNLOAD.test(url.pathname) && !postAddress(url) && docsStrength(segmentsOf(url), url.hostname) !== null;

/** True for a page that may well be documentation: enough to excuse a site, not to hold it to anything. */
export const mayBeDocs = (page: Page): boolean => docsPage(page) !== null
  || (page.html !== null && mayBeDocsAddress(new URL(page.response.finalUrl)) && showsCode(page.html));

const LISTED = 3;          // pages of the run that are asked

/**
 * The address of a page of the site that is developer documentation: among the
 * first pages of the run at such an address, then at /docs and /developers.
 * Null when there is none. Throws when none is and one could not be read.
 */
export async function docsSign(ctx: SiteContext): Promise<string | null> {
  const site = new URL(ctx.site);
  // a site that answers every address with one page shows no documentation
  const home = (await homePage(ctx)).response.body;
  const listed = ctx.pages.filter((page) => docsAddress(new URL(page))).slice(0, LISTED);
  const usual = ['/docs', '/developers'].map((path) => new URL(path, site).href);
  let unread: { reason: unknown } | null = null;
  for (const url of new Set([...listed, ...usual])) {
    try {
      const response = listed.includes(url) ? await ctx.fetcher.get(url) : await readAddress(ctx, url, { page: true, guessed: true });
      requireAnswer(response);
      if (response.status !== 200) continue;
      if (response.truncated) throw new Error(`${url} is larger than 5 MB`);
      if (!isHtml(response) || response.body === home
        || !sameHostname(new URL(response.finalUrl).hostname, site.hostname)) continue;
      if (docsPage({ url, response, html: parseHtml(response.body) }) !== null) return response.finalUrl;
    } catch (error) {
      // documentation on another site is not that of this one
      if (!(error instanceof NotReadError)) unread ??= { reason: error };
    }
  }
  if (unread !== null) throw new Error(reasonOf(unread.reason), { cause: unread.reason });
  return null;
}
