// What a check of the own scanner is given and what it answers, and the
// helpers that checks share for reading HTML.
import { parse, TextNode, type HTMLElement, type Node } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import type { Deps, Status } from '../types.ts';
import type { Fetched, Fetcher } from './fetcher.ts';

export interface Finding { status: Status; message: string }
export interface Page { url: string; response: Fetched; html: HTMLElement | null }   // null when not HTML
export interface SiteContext {
  site: string;
  fetcher: Fetcher;
  pages: string[];
  dns: string[];                   // the hosts whose DNS records are checked
  lookup: Deps['lookup'];
  version: string;                 // of this tool
  rules: ReadonlySet<string>;      // the ids of the rules that the run checks
}
export type Check =
  | { rule: string; judges: 'site'; run(ctx: SiteContext): Promise<Finding> }
  | {
    rule: string;
    judges: 'page';
    run(page: Page, ctx: SiteContext): Promise<Finding>;
    /**
     * Judges the answer to a page's request that is no page to read: a redirect to another origin,
     * an error status except 429 and 5xx, not HTML, or over 5 MB. `null` leaves it to the engine.
     */
    judgeUnread?(response: Fetched, ctx: SiteContext): Promise<Finding | null>;
  };

/** A file or page that was not read, because its address or that of a redirect was not asked. It may be there. */
export class NotReadError extends Error {}

/** An address that no site has. */
export const MISSING_PATH = '/rollcall-missing-page-check-7f3a9c';

/** True when what `before` characters of `all` come before is near the start. */
export const isEarly = (before: number, all: number): boolean => before <= 5_000 || before <= all * 0.1;

/** What went wrong. `fetch failed` alone says nothing; its cause does. */
export function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  // an error made with another's reason has its cause's words already
  return error.cause instanceof Error && !error.message.includes(error.cause.message)
    ? `${error.message}: ${error.cause.message}` : error.message;
}

/** Throws when the server was too busy or failed: that says nothing about what the site serves. */
export function requireAnswer({ finalUrl, status }: Fetched, client?: string): void {
  if (status !== 429 && status < 500) return;
  throw new Error(`${finalUrl} answered ${client === undefined ? '' : `${client} with `}${status}`);
}

/** The media type of the response, in lower case and without parameters; '' for none. */
export const typeOf = ({ headers }: Pick<Fetched, 'headers'>): string =>
  headers.get('content-type')?.split(';')[0]!.trim().toLowerCase() ?? '';

/** The body's JSON value, or null when the body is not JSON. A byte order mark is allowed. */
export function readJson({ body }: Pick<Fetched, 'body'>): { value: unknown } | null {
  try {
    return { value: JSON.parse(body.replace(/^\uFEFF/, '')) as unknown };
  } catch {
    return null;
  }
}

/**
 * True when the response is a web page and not a text file, by how its body
 * starts: a server can label a text file text/html, so the label only makes
 * any tag at the start enough.
 */
export function isHtml(response: Pick<Fetched, 'headers' | 'body'>): boolean {
  // trimStart takes a byte order mark with the white space
  return (typeOf(response) === 'text/html' ? /^<[!?a-z]/i : /^(<!doctype html|<html)/i)
    .test(response.body.trimStart());
}

/** Why the response is not a text file of the site, or null when it is one. */
export function notTextFile(response: Fetched): string | null {
  if (response.status !== 200) return `answered ${response.status}`;
  return isHtml(response) ? 'is HTML, not a text file' : null;
}

export type JsonFile = { url: string; response: Fetched; value: Record<string, unknown> } | { none: string };

/** The JSON object that a response holds, whatever its media type, or why there is none. */
export function jsonObjectOf(response: Fetched): JsonFile {
  if (response.status !== 200) return { none: `answered ${response.status}` };
  if (isHtml(response)) return { none: 'is HTML, not JSON' };
  const json = readJson(response);
  if (json === null) return { none: 'is not JSON' };
  return isObject(json.value) ? { url: response.url, response, value: json.value } : { none: 'is not a JSON object' };
}

/** The first address that a survey of the site could not read, null for none. */
export type Failed = { error: unknown } | null;

/** Makes `work` run once for each run and key, so that several checks share what it finds, a rejection too. */
export function perRun<T>(
  work: (ctx: SiteContext, key: string) => Promise<T>,
): (ctx: SiteContext, key?: string) => Promise<T> {
  const runs = new WeakMap<SiteContext, Map<string, Promise<T>>>();
  return (ctx, key = '') => {
    const kept = runs.get(ctx) ?? new Map<string, Promise<T>>();
    runs.set(ctx, kept);
    const result = kept.get(key) ?? work(ctx, key);
    kept.set(key, result);
    return result;
  };
}

// the worst first; what could not be read comes after a fail
const WORST = ['fail', 'error', 'warn', 'pass', 'skip'] as const;

/**
 * The worst of the verdicts on several things of one kind, the first of its status, or undefined
 * when there are none. Throws the reason when the worst is that one could not be judged.
 */
export async function worstOf(verdicts: Array<Promise<Finding>>): Promise<Finding | undefined> {
  const settled = await Promise.all(verdicts.map((verdict): Promise<Finding | { status: 'error'; error: unknown }> =>
    verdict.catch((error: unknown) => ({ status: 'error', error }))));
  const worst = WORST.flatMap((status) => settled.filter((verdict) => verdict.status === status))[0];
  if (worst !== undefined && 'error' in worst) throw worst.error;
  return worst;
}

/** Why a page was not read that redirects to a sign-in or to another address that is not asked, or null. */
export function unfollowedOf({ url, unfollowed }: Fetched): string | null {
  if (unfollowed === undefined) return null;
  const { to, signIn, why } = unfollowed;
  return signIn ? `${url} redirects to a sign-in, ${cut(to)}, which was not followed`
    : `${url} redirects to ${cut(to)}, which was not followed: ${why}`;
}

function requireFollowed(response: Fetched): void {
  const why = unfollowedOf(response);
  if (why !== null) throw new NotReadError(why);
}

/** The home page's headers after redirects, and where they came from. Throws when it answers with an error. */
export async function homeHeaders(ctx: SiteContext): Promise<{ url: string; headers: Headers }> {
  const response = await ctx.fetcher.get(ctx.site);
  requireFollowed(response);
  const { status, headers, finalUrl } = response;
  // an error page's headers say little about the site
  if (status >= 400) throw new Error(`the home page answered ${status}`);
  return { url: finalUrl, headers };
}

// The tree of the home page by its response, which the fetcher keeps for the
// run. Only that page's: a tree is many times the size of its HTML.
const homes = new WeakMap<Fetched, HTMLElement>();

/** The home page after redirects, parsed once for the run: do not change its tree. Throws when there is no page to judge. */
export async function homePage(ctx: SiteContext): Promise<{ url: string; response: Fetched; root: HTMLElement }> {
  const response = await ctx.fetcher.get(ctx.site);
  requireFollowed(response);
  requireAnswer(response);
  if (response.status >= 400) throw new Error(`the home page answered ${response.status}`);
  if (response.truncated) throw new Error('the home page is larger than 5 MB');
  if (!isHtml(response)) throw new Error('the home page is not HTML');
  const root = homes.get(response) ?? parseHtml(response.body);
  homes.set(response, root);
  return { url: response.finalUrl, response, root };
}

/**
 * As `homePage`, or null where there is no page to read: the site answers with data, such as an API's own host, or
 * redirects to a sign-in. `noHome` says which.
 */
export async function homeIfPage(ctx: SiteContext): Promise<Awaited<ReturnType<typeof homePage>> | null> {
  const response = await ctx.fetcher.get(ctx.site);
  requireAnswer(response);
  return response.status < 400 && !response.truncated && !isHtml(response) ? null : homePage(ctx);
}

export const noHome = async (ctx: SiteContext): Promise<string> =>
  unfollowedOf(await ctx.fetcher.get(ctx.site)) ?? `${ctx.site} is not a web page`;

/** A header as a message names it, a long value cut short. */
export function headerAsFound(name: string, value: string): string {
  return `${name}: ${cut(value)}`;
}

// elements whose text a reader of the page does not see
const UNSEEN = new Set(['script', 'style', 'template', 'noscript']);
/** The elements that a browser sets apart from the text around them, by name. */
export const BLOCKS: ReadonlySet<string> = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'br', 'caption', 'dd', 'details', 'dialog', 'div',
  'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'head', 'header', 'hr', 'html', 'li', 'main', 'nav', 'ol', 'option', 'p', 'pre', 'section', 'summary',
  'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'title', 'tr', 'ul',
]);

// The end of a tag after an unquoted value that ends in a slash, such as
// `<a href=/posts/>`. The slash is part of the value, but the parser takes
// `/>` for the end of an element without content, so white space goes
// between the two. It is a form feed, for `visibleText` to know it again
// where the pattern met text and not a tag.
const SLASH_END = /(=[^\s"'<>=]*\/)>/g;
const SET_APART = '/\f>';

// The parser looks for the end of a comment again from each `<!--`, to the end
// of the page when there is none, which takes minutes for a page full of them.
// After this many without an end, a form feed keeps the rest from being looked
// at. They stay text, as they are to the parser without it.
const OPEN_COMMENTS = 100;

function boundComments(body: string): string {
  const ended = body.lastIndexOf('-->') + 1;
  let open = 0;
  return body.slice(0, ended)
    + body.slice(ended).replace(/<!--/g, (start) => ((open += 1) > OPEN_COMMENTS ? '<\f!--' : start));
}

/**
 * Runs `work`, a parse, without the parser's removal of each new text from its
 * parent before it is added there. That removal copies the list of the
 * parent's children, so the time grew with the square of their number, and it
 * never finds the text: a parse only adds. The parser is shared with afdocs,
 * so its class is left as it was found; a parse gives no other code a turn.
 *
 * This works around `node-html-parser` 7.1.0. It can go when the parser is
 * 9.0.2 or later, which fixed the cause, and the trees of that version have
 * been checked against the tests that pin them.
 */
function onlyAdding<T>(work: () => T): T {
  const owned = Object.hasOwn(TextNode.prototype, 'remove');
  const { remove } = TextNode.prototype;
  TextNode.prototype.remove = function kept() { return this; };
  try {
    return work();
  } finally {
    // an inherited method is put back by taking ours away
    if (owned) TextNode.prototype.remove = remove;
    else Reflect.deleteProperty(TextNode.prototype, 'remove');
  }
}

/**
 * A page's HTML as a tree, near to the one a browser makes but not the same:
 * the parser repairs less, and takes a `/>` after a quoted value or a space
 * for the end of the element. Takes time in proportion to the page's size,
 * whatever is in it.
 */
export function parseHtml(body: string): HTMLElement {
  return onlyAdding(() => parse(boundComments(body).replace(SLASH_END, '$1\f>'), {
    // the parser's repair of unclosed tags takes minutes for a few kilobytes of them
    parseNoneClosedTags: true,
    // `pre` is left to be parsed, as its content is HTML
    blockTextElements: { script: true, style: true, noscript: true },
  }));
}

/** A page check's tree. The engine gives page checks only pages that it parsed. */
export function pageHtml({ url, html }: Page): HTMLElement {
  if (html === null) throw new Error(`${url} is not HTML`);
  return html;
}

/** An element's name in lower case; '' for the root of a tree. */
export const tagOf = (element: HTMLElement): string => element.rawTagName?.toLowerCase() ?? '';

export const isBlock = (element: HTMLElement): boolean => BLOCKS.has(tagOf(element));

/** True for an element that no reader can use, with all under it: a hidden or an inert one. */
export const isHidden = (element: HTMLElement): boolean => element.hasAttribute('hidden')
  || element.hasAttribute('inert') || element.getAttribute('aria-hidden')?.toLowerCase() === 'true';

const UNSHOWN = /(?:^|;)\s*display\s*:\s*none/i;

/** True for an element that no reader sees as the page loads: a hidden one, a closed dialog, or one not displayed. */
export const isUnshown = (element: HTMLElement): boolean => isHidden(element)
  || (tagOf(element) === 'dialog' && !element.hasAttribute('open'))
  || UNSHOWN.test(element.getAttribute('style') ?? '');

/** The role that `role` gives an element, which is the first one it lists. */
export const roleOf = (element: HTMLElement): string =>
  oneLine(element.getAttribute('role') ?? '').split(' ')[0]!.toLowerCase();

export const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** The words that the attribute `name` of an element lists, such as its classes. */
export const wordsOf = (element: HTMLElement, name: string): string[] =>
  oneLine(element.getAttribute(name) ?? '').split(' ').filter((word) => word !== '');

/** How many characters a text has, by code point, with each run of white space as one. */
export const lengthOf = (text: string): number => [...oneLine(text)].length;

/** The source of a script as it was served, without what `parseHtml` put in it. */
export const scriptText = (script: HTMLElement): string => script.rawText.replaceAll(SET_APART, '/>');

const HEAD_ONLY = new Set(['title', 'script', 'style', 'meta', 'link', 'base']);

/** The text that a page's body shows. `skips` names what else to leave out; the text stops before `ends`. */
export function pageText(
  root: HTMLElement, skips: (element: HTMLElement) => boolean = () => false, ends?: Reading['ends'],
): string {
  const body = elements(root).find((element) => tagOf(element) === 'body');
  // the body and </head> tags are optional: without a body, count all that only a head does not hold
  return body === undefined
    ? visibleText(root, { skips: (element) => HEAD_ONLY.has(tagOf(element)) || skips(element), ends })
      .replace(/<!doctype[^<>]*>/i, '')
    : visibleText(body, { skips, ends });
}

// the `type` of a script that is code: none, `module` or a JavaScript MIME type, parameters
// aside. Any other is data, such as JSON-LD or an import map
const RUNS = /^(|module|(application|text)\/(x-)?(ecma|java)script|text\/(javascript1\.[0-5]|jscript|livescript))$/;

/** True for a script element that holds or loads code that a browser runs. */
export const runs = (element: HTMLElement): boolean =>
  tagOf(element) === 'script' && RUNS.test((element.getAttribute('type') ?? '').split(';')[0]!.trim().toLowerCase());

/** A value as a message names it, a long one cut short. */
export const cut = (value: string): string => (value.length > 200 ? `${value.slice(0, 200)}...` : value);

// what a browser that runs scripts does not show as part of the page
const UNJUDGED = new Set(['template', 'noscript']);

/** The elements under `root` in document order, without those that `skips` names and all under them. */
export function elements(root: HTMLElement, skips: (element: HTMLElement) => boolean = () => false): HTMLElement[] {
  const found: HTMLElement[] = [];
  const left: HTMLElement[] = [root];
  for (let element = left.pop(); element !== undefined; element = left.pop()) {
    if (element !== root) found.push(element);
    for (let index = element.childNodes.length - 1; index >= 0; index -= 1) {
      const child = element.childNodes[index]!;
      if (child instanceof TextNode) continue;
      const next = child as HTMLElement;   // comments are not parsed
      if (!UNJUDGED.has(tagOf(next)) && !skips(next)) left.push(next);
    }
  }
  return found;
}

export interface Reading {
  skips?: (element: HTMLElement) => boolean;                 // left out, with all under it
  ends?: (element: HTMLElement) => boolean;                  // the text stops before it; never asked of `root`
  standsFor?: (element: HTMLElement) => string | undefined;  // text in place of its content
  around?: (element: HTMLElement) => [start: string, end: string] | undefined;   // text put before and after its content
  apart?: boolean;                                           // every element sets its text apart, not only a block
  /**
   * Stops the walk once it has `characters` of text, or `left` is spent. `left` is what
   * several walks may still cost together: one for each node, and one for each character.
   */
  bound?: { characters: number; left: number };
}

/** The text under `root` in document order, entities decoded, blocks set apart by a space. */
export function visibleText(root: HTMLElement, reading: Reading = {}): string {
  const {
    skips = () => false, ends = () => false, standsFor = () => undefined, around = () => undefined, apart: allApart = false,
  } = reading;
  const { bound } = reading;
  let characters = 0;           // of `text`, without the white space around each part
  let text = '';
  let apart = false;            // a block began or ended since the last text
  let spaced = true;            // `text` is empty or ends in white space
  // a list of its own: a hostile page can nest deeper than a call stack.
  // null marks the end of a block
  const left: Array<Node | string | null> = [root];
  for (let node = left.pop(); node !== undefined; node = left.pop()) {
    if (bound !== undefined && (characters >= bound.characters || bound.left <= 0)) break;
    if (node === null) {
      apart = true;
    } else if (typeof node === 'string' || node instanceof TextNode) {
      const next = typeof node === 'string' ? node : node.text.replaceAll(SET_APART, '/>');
      if (apart && !spaced && !/^\s/.test(next)) text += ' ';
      text += next;
      if (bound !== undefined) {
        characters += next.trim().length;
        bound.left -= next.length;
      }
      spaced = /\s$/.test(next);
      apart = false;
    } else {
      const element = node as HTMLElement;
      if (bound !== undefined) bound.left -= 1 + element.childNodes.length;
      if (UNSEEN.has(tagOf(element)) || skips(element)) continue;
      if (element !== root && ends(element)) break;
      if (allApart || isBlock(element)) {
        apart = true;
        left.push(null);
      }
      const marks = around(element);
      if (marks !== undefined) left.push(marks[1]);
      const instead = standsFor(element);
      if (instead !== undefined) left.push(` ${instead} `);
      else for (let index = node.childNodes.length - 1; index >= 0; index -= 1) left.push(node.childNodes[index]!);
      if (marks !== undefined) left.push(marks[0]);
    }
  }
  return text;
}
