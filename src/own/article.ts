// What is an article's own on a page, and whether the page shows who wrote it.
// A comment has an author and a date too, so it is left out.
import { TextNode, type HTMLElement } from 'node-html-parser';
import { isBlock, isHidden, oneLine, tagOf } from './check.ts';
import { ARTICLE_TYPES, itemTypes } from './json-ld.ts';

// a class or an id of a comment or of what holds the comments
const COMMENTS = /^(?:comments?(?:[-_](?:list|body|area|section|thread|content|meta|author|wrap|wrapper|container))?|commentlist|disqus.*)$/i;
const COMMENT_TYPES = new Set(['Comment', 'UserComments', 'Review', 'Answer']);
const PAGE_WIDE = new Set(['html', 'body', 'main', 'article']);

const words = (element: HTMLElement, name: string): string[] =>
  oneLine(element.getAttribute(name) ?? '').split(' ').filter((word) => word !== '');

const isComment = (element: HTMLElement): boolean => !PAGE_WIDE.has(tagOf(element))
  && [...words(element, 'class'), ...words(element, 'id')].some((word) => COMMENTS.test(word));

/**
 * The elements under `root` in document order, without hidden ones, comments,
 * and articles in an article. An item of another type in the article's
 * microdata is given without what it holds, as that is not the article's.
 */
export function ownElements(root: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  const left = [{ element: root, inArticle: tagOf(root) === 'article', inItem: false }];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const { element } = next;
    let { inArticle, inItem } = next;
    if (element !== root) {
      const tag = tagOf(element);
      if (tag === 'template' || tag === 'noscript' || isHidden(element) || isComment(element)) continue;
      if (tag === 'article' && inArticle) continue;
      found.push(element);
      inArticle ||= tag === 'article';
      const types = itemTypes(element);
      if (types.some((type) => ARTICLE_TYPES.has(type))) inItem = true;
      else if (types.some((type) => COMMENT_TYPES.has(type))
        || inItem && types.length > 0 && !types.every((type) => type.endsWith('Page'))
        || words(element, 'itemprop').includes('comment')) continue;
    }
    for (let index = element.childNodes.length - 1; index >= 0; index -= 1) {
      const child = element.childNodes[index]!;
      if (!(child instanceof TextNode)) left.push({ element: child as HTMLElement, inArticle, inItem });
    }
  }
  return found;
}

const MOST_NODES = 100;                  // read of one line, so that many lines stay fast

// the text of an element, or null when it is more than `most` characters
function shortText(element: HTMLElement, most: number): string | null {
  let text = '';
  let read = 0;
  const left: Array<HTMLElement | TextNode> = [element];
  for (let node = left.pop(); node !== undefined; node = left.pop()) {
    read += 1;
    if (read > MOST_NODES || text.length > 2 * most) return null;
    if (node instanceof TextNode) {
      text += node.text;
      continue;
    }
    const tag = tagOf(node);
    if (tag === 'script' || tag === 'style') continue;
    if (tag === 'img') text += ` ${node.getAttribute('alt') ?? ''} `;
    if (isBlock(node)) text += ' ';
    if (node.childNodes.length > MOST_NODES) return null;
    for (let index = node.childNodes.length - 1; index >= 0; index -= 1) {
      left.push(node.childNodes[index] as HTMLElement | TextNode);
    }
  }
  const line = oneLine(text);
  return line.length > most ? null : line;
}

const MARK = /(?:^|[-_])(?:author|byline|by-line)(?:$|[-_])/i;
const NOT_A_BYLINE = new Set(['html', 'head', 'body', 'main', 'article', 'meta', 'link', 'script', 'style']);

function markOf(element: HTMLElement): string | null {
  if (words(element, 'rel').some((word) => word.toLowerCase() === 'author')) return 'a rel="author" link';
  if (words(element, 'itemprop').includes('author')) return 'an element with itemprop="author"';
  const name = words(element, 'class').find((word) => MARK.test(word.replace(/([a-z])(?=[A-Z])/g, '$1-')));
  return name === undefined ? null : `an element with class="${name.slice(0, 100)}"`;
}

// "By" and a name, in the languages that `trust-pages` knows
const BY = /^(?:[Bb]y|BY|[Ww]ritten by|[Pp]osted by|[Vv]on|VON|[Pp]ar|PAR|[Pp]or|POR|[Dd]i|DI|[Dd]oor|DOOR)(?: ?:)? \p{Lu}/u;
const NEAR = 10;                         // elements before and after a heading or a date

/** Where among `found`, the elements of a page in order, it shows who wrote it, or null. */
export function bylineOf(found: HTMLElement[]): string | null {
  for (const element of found) {
    if (NOT_A_BYLINE.has(tagOf(element))) continue;
    const mark = markOf(element);
    // a name, not an empty element or a box of text
    if (mark !== null && /\p{L}/u.test(shortText(element, 300) ?? '')) return mark;
  }
  let read = 0;                          // up to here the lines were read
  for (const [index, element] of found.entries()) {
    if (!['h1', 'time'].includes(tagOf(element))) continue;
    for (read = Math.max(read, index - NEAR); read < Math.min(found.length, index + NEAR + 1); read += 1) {
      const line = shortText(found[read]!, 100);
      if (line !== null && BY.test(line)) return `the line "${line}"`;
    }
  }
  return null;
}
