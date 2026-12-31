// What is an article's own on a page, and whether the page shows who wrote it.
// A comment has an author and a date too, so it is left out.
import { TextNode, type HTMLElement } from 'node-html-parser';
import { isBlock, isHidden, oneLine, tagOf, wordsOf } from './check.ts';
import { ARTICLE_TYPES, itemTypes } from './json-ld.ts';

// a class or an id of a comment or of what holds the comments
const COMMENTS = /^(?:comments?(?:[-_](?:list|body|area|section|thread|content|meta|author|wrap|wrapper|container))?|commentlist|disqus.*)$/i;
const COMMENT_TYPES = new Set(['Comment', 'UserComments', 'Review', 'Answer']);
const PAGE_WIDE = new Set(['html', 'body', 'main', 'article']);

const isComment = (element: HTMLElement): boolean => !PAGE_WIDE.has(tagOf(element))
  && [...wordsOf(element, 'class'), ...wordsOf(element, 'id')].some((word) => COMMENTS.test(word));

/**
 * The elements under `root` in document order, without hidden ones, comments,
 * and articles in an article. An item of another type in the article's
 * microdata is given without what it holds, as that is not the article's. What
 * `skips` takes is left out with what it holds, but for the page and an article.
 */
export function ownElements(root: HTMLElement, skips: (element: HTMLElement) => boolean = () => false): HTMLElement[] {
  const found: HTMLElement[] = [];
  const left = [{ element: root, inArticle: tagOf(root) === 'article', inItem: false }];
  for (let next = left.pop(); next !== undefined; next = left.pop()) {
    const { element } = next;
    let { inArticle, inItem } = next;
    if (element !== root) {
      const tag = tagOf(element);
      if (tag === 'template' || tag === 'noscript' || isHidden(element) || isComment(element)) continue;
      if (!PAGE_WIDE.has(tag) && skips(element)) continue;
      if (tag === 'article' && inArticle) continue;
      found.push(element);
      inArticle ||= tag === 'article';
      const types = itemTypes(element);
      if (types.some((type) => ARTICLE_TYPES.has(type))) inItem = true;
      else if (types.some((type) => COMMENT_TYPES.has(type))
        || inItem && types.length > 0 && !types.every((type) => type.endsWith('Page'))
        || wordsOf(element, 'itemprop').includes('comment')) continue;
    }
    for (let index = element.childNodes.length - 1; index >= 0; index -= 1) {
      const child = element.childNodes[index]!;
      if (!(child instanceof TextNode)) left.push({ element: child as HTMLElement, inArticle, inItem });
    }
  }
  return found;
}

const MOST_NODES = 100;                  // of one line
const MOST_RAW = 4_000;                  // characters of source in one text node of a line
const MOST_TEXT = 600;                   // characters of a line, more than any that is asked for

interface Line { text: string; nodes: number }

// the line that an element makes of its text and the lines of its child
// elements, or null when it is too long to be one
function joined(element: HTMLElement, read: ReadonlyMap<HTMLElement, Line | null>): Line | null {
  const tag = tagOf(element);
  const line: Line = { text: '', nodes: 1 };
  if (tag === 'script' || tag === 'style') return line;
  if (element.childNodes.length > MOST_NODES) return null;
  const add = (text: string): void => {
    line.text += line.text.endsWith(' ') && text.startsWith(' ') ? text.slice(1) : text;
  };
  if (isBlock(element)) add(' ');
  if (tag === 'img') add(` ${oneLine(element.getAttribute('alt') ?? '')} `);
  for (const node of element.childNodes) {
    if (node instanceof TextNode) {
      // asked before `text`, which decodes all of it
      if (node.rawText.length > MOST_RAW) return null;
      add(node.text.replace(/\s+/g, ' '));
      line.nodes += 1;
    } else {
      const under = read.get(node as HTMLElement);
      if (!under) return null;
      add(under.text);
      line.nodes += under.nodes;
    }
  }
  if (isBlock(element)) add(' ');
  return line.nodes > MOST_NODES || line.text.length > MOST_TEXT ? null : line;
}

// Reads the text of an element as one line, or null when it is more than
// `most` characters. A hostile page nests what is asked for, so the line of
// each element is made once, from those of its children.
function lineReader(): (element: HTMLElement, most: number) => string | null {
  const read = new Map<HTMLElement, Line | null>();
  return (asked, most) => {
    const left = [asked];
    for (let element = left.at(-1); element !== undefined; element = left.at(-1)) {
      const before = left.length;
      // with more children than a line has, none of them is needed
      if (!read.has(element) && element.childNodes.length <= MOST_NODES) {
        for (const node of element.childNodes) {
          if (!(node instanceof TextNode) && !read.has(node as HTMLElement)) left.push(node as HTMLElement);
        }
      }
      if (left.length > before) continue;
      left.pop();
      if (!read.has(element)) read.set(element, joined(element, read));
    }
    const text = read.get(asked)?.text.trim() ?? null;
    return text === null || text.length > most ? null : text;
  };
}

/** Where a page shows who wrote it. `sure` is false for a sign that can also mean something else. */
export interface Byline { where: string; sure: boolean }

const MARKS = new Set(['author', 'byline']);
// a name that only holds such a word, as `post-author` does, but `menu-author` too
const LIKE_MARK = /(?:^|[-_])(?:author|byline|by-line)(?:$|[-_])/i;
const NOT_A_BYLINE = new Set(['html', 'head', 'body', 'main', 'article', 'meta', 'link', 'script', 'style']);

// `apart` says that a class there says nothing for sure
function markOf(element: HTMLElement, apart: boolean): Byline | null {
  if (wordsOf(element, 'rel').some((word) => word.toLowerCase() === 'author')) {
    return { where: 'a rel="author" link', sure: true };
  }
  if (wordsOf(element, 'itemprop').includes('author')) {
    return { where: 'an element with itemprop="author"', sure: true };
  }
  const classes = wordsOf(element, 'class');
  const whole = classes.find((word) => MARKS.has(word.toLowerCase()));
  const name = whole ?? classes.find((word) => LIKE_MARK.test(word.replace(/([a-z])(?=[A-Z])/g, '$1-')));
  return name === undefined ? null
    : { where: `an element with class="${name.slice(0, 100)}"`, sure: whole !== undefined && !apart };
}

// "By" in the languages that `trust-pages` knows, then a word with a capital
const BY = '^(?:[Bb]y|BY|[Ww]ritten by|[Pp]osted by|[Vv]on|VON|[Pp]ar|PAR|[Pp]or|POR|[Dd]i|DI|[Dd]oor|DOOR)(?: ?:)? ';
const LIKE_LINE = new RegExp(`${BY}\\p{Lu}`, 'u');
// one to four names or initials and nothing else, so that "By Hand, every day." is none
const NAME = "(?:(?:\\p{Lu}\\.-?)+|\\p{Lu}[\\p{L}\\p{M}'\u2019-]*)";
const LINE = new RegExp(`${BY}${NAME}(?: ${NAME}){0,3}$`, 'u');
const NEAR = 10;                         // elements before and after a heading or a date

// The elements in a menu, and those in a part beside the content: an <aside>,
// or a <header> or <footer> of the page and not of its article.
function places(found: HTMLElement[]): { menu: Set<HTMLElement>; apart: Set<HTMLElement> } {
  const menu = new Set<HTMLElement>();
  const apart = new Set<HTMLElement>();
  const content = new Set<HTMLElement>();
  // a parent comes before its children
  for (const element of found) {
    const tag = tagOf(element);
    const above = element.parentNode!;
    if (tag === 'main' || tag === 'article' || content.has(above)) content.add(element);
    if (tag === 'nav' || menu.has(above)) menu.add(element);
    if (tag === 'aside' || apart.has(above) || (tag === 'header' || tag === 'footer') && !content.has(element)) {
      apart.add(element);
    }
  }
  return { menu, apart };
}

/** Where among `found`, the elements of a page in order, it shows who wrote it, a sure sign first, or null. */
export function bylineOf(found: HTMLElement[]): Byline | null {
  const { menu, apart } = places(found);
  const lineOf = lineReader();
  let unsure: Byline | null = null;
  for (const element of found) {
    if (NOT_A_BYLINE.has(tagOf(element))) continue;
    const mark = markOf(element, menu.has(element) || apart.has(element));
    // a name, not an empty element or a box of text; a menu names other pages
    if (mark === null || !mark.sure && menu.has(element) || !/\p{L}/u.test(lineOf(element, 300) ?? '')) continue;
    if (mark.sure) return mark;
    unsure ??= mark;
  }
  let read = 0;                          // up to here the lines were read
  for (const [index, element] of found.entries()) {
    if (!['h1', 'time'].includes(tagOf(element))) continue;
    for (read = Math.max(read, index - NEAR); read < Math.min(found.length, index + NEAR + 1); read += 1) {
      const line = lineOf(found[read]!, 100);
      if (line === null || !LIKE_LINE.test(line)) continue;
      const byline = { where: `the line "${line}"`, sure: LINE.test(line) };
      if (byline.sure) return byline;
      unsure ??= byline;
    }
  }
  return unsure;
}
