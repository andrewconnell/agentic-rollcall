// What a check of the own scanner is given and what it answers, and the
// helpers that checks share for reading HTML.
import { TextNode, type HTMLElement, type Node } from 'node-html-parser';
import type { Status } from '../types.ts';
import type { Fetched, Fetcher } from './fetcher.ts';

export interface Finding { status: Status; message: string }
export interface Page { url: string; response: Fetched; html: HTMLElement | null }   // null when not HTML
export interface SiteContext { site: string; fetcher: Fetcher; pages: string[] }
export type Check =
  | { rule: string; judges: 'site'; run(ctx: SiteContext): Promise<Finding> }
  | { rule: string; judges: 'page'; run(page: Page, ctx: SiteContext): Promise<Finding> };

// elements whose text a reader of the page does not see
const UNSEEN = new Set(['script', 'style', 'template', 'noscript']);

/** The text under `root` in document order, entities decoded. */
export function visibleText(root: HTMLElement): string {
  let text = '';
  // a list of its own: a hostile page can nest deeper than a call stack
  const left: Node[] = [root];
  for (let node = left.pop(); node !== undefined; node = left.pop()) {
    if (node instanceof TextNode) {
      text += node.text;
    } else if (!UNSEEN.has((node as HTMLElement).rawTagName?.toLowerCase())) {
      for (let index = node.childNodes.length - 1; index >= 0; index -= 1) left.push(node.childNodes[index]!);
    }
  }
  return text;
}
