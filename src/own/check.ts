// What a check of the own scanner is given and what it answers, and the
// helpers that checks share for reading HTML.
import { parse, TextNode, type HTMLElement, type Node } from 'node-html-parser';
import type { Status } from '../types.ts';
import type { Fetched, Fetcher } from './fetcher.ts';

export interface Finding { status: Status; message: string }
export interface Page { url: string; response: Fetched; html: HTMLElement | null }   // null when not HTML
export interface SiteContext { site: string; fetcher: Fetcher; pages: string[] }
export type Check =
  | { rule: string; judges: 'site'; run(ctx: SiteContext): Promise<Finding> }
  | { rule: string; judges: 'page'; run(page: Page, ctx: SiteContext): Promise<Finding> };

/** What went wrong. `fetch failed` alone says nothing; its cause does. */
export function reasonOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  return error.cause instanceof Error ? `${error.message}: ${error.cause.message}` : error.message;
}

/** True when the response is a web page, by its content type or by how its body starts. */
export function isHtml({ headers, body }: Fetched): boolean {
  const type = headers.get('content-type')?.split(';')[0]!.trim().toLowerCase();
  // trimStart takes a byte order mark with the white space
  return type === 'text/html' || /^(<!doctype html|<html)/i.test(body.trimStart());
}

/** A file of the site. Throws when it is served but is too large to have been read whole. */
export async function readFile(ctx: SiteContext, path: string): Promise<Fetched> {
  const response = await ctx.fetcher.get(new URL(path, ctx.site).href);
  if (response.status === 200 && response.truncated) throw new Error(`${response.url} is larger than 5 MB`);
  return response;
}

/** Why the response is not a text file of the site, or null when it is one. */
export function notTextFile(response: Fetched): string | null {
  if (response.status !== 200) return `answered ${response.status}`;
  return isHtml(response) ? 'is HTML, not a text file' : null;
}

/** The home page's headers after redirects, and where they came from. Throws when it answers with an error. */
export async function homeHeaders(ctx: SiteContext): Promise<{ url: string; headers: Headers }> {
  const { status, headers, finalUrl } = await ctx.fetcher.get(ctx.site);
  // an error page's headers say little about the site
  if (status >= 400) throw new Error(`the home page answered ${status}`);
  return { url: finalUrl, headers };
}

/** A header as a message names it, a long value cut short. */
export function headerAsFound(name: string, value: string): string {
  return `${name}: ${value.length > 200 ? `${value.slice(0, 200)}...` : value}`;
}

// elements whose text a reader of the page does not see
const UNSEEN = new Set(['script', 'style', 'template', 'noscript']);
// elements that a browser sets apart from the text around them
const BLOCKS = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'br', 'caption', 'dd', 'details', 'dialog', 'div',
  'dl', 'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'head', 'header', 'hr', 'html', 'li', 'main', 'nav', 'ol', 'option', 'p', 'pre', 'section', 'summary',
  'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'title', 'tr', 'ul',
]);

/** A page's HTML as a tree. Takes any input, in time that grows with its length. */
export function parseHtml(body: string): HTMLElement {
  return parse(body, {
    // the parser's repair of unclosed tags takes minutes for a few kilobytes of them
    parseNoneClosedTags: true,
    // `pre` is left to be parsed, as its content is HTML
    blockTextElements: { script: true, style: true, noscript: true },
  });
}

/** The text under `root` in document order, entities decoded, blocks set apart by a space. */
export function visibleText(root: HTMLElement): string {
  let text = '';
  let apart = false;            // a block began or ended since the last text
  let spaced = true;            // `text` is empty or ends in white space
  // a list of its own: a hostile page can nest deeper than a call stack.
  // null marks the end of a block
  const left: Array<Node | null> = [root];
  for (let node = left.pop(); node !== undefined; node = left.pop()) {
    if (node === null) {
      apart = true;
    } else if (node instanceof TextNode) {
      const next = node.text;
      if (apart && !spaced && !/^\s/.test(next)) text += ' ';
      text += next;
      spaced = /\s$/.test(next);
      apart = false;
    } else {
      const name = (node as HTMLElement).rawTagName?.toLowerCase();
      if (UNSEEN.has(name)) continue;
      if (BLOCKS.has(name)) {
        apart = true;
        left.push(null);
      }
      for (let index = node.childNodes.length - 1; index >= 0; index -= 1) left.push(node.childNodes[index]!);
    }
  }
  return text;
}
