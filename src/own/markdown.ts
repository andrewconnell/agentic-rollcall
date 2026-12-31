// What several checks read of markdown: its lines, links and text, whether a
// response is markdown, and where a page's markdown version would be.
import { TextNode } from 'node-html-parser';
import {
  BLOCKS, elements, isHtml, pageHtml, requireAnswer, tagOf, typeOf, type Page, type SiteContext,
} from './check.ts';
import type { Fetched } from './fetcher.ts';
import { readAddress } from './files.ts';

export interface MarkdownLine {
  kind: 'text' | 'code' | 'fence' | 'raw' | 'front';   // `code` is fenced or indented; `raw` is HTML with no markdown in it
  text: string;            // as written, without its line end
  start: number;           // where it starts in the source, as a string index
}
export interface Fence {
  line: number;            // of its opener, counted from 1
  info: string;            // what follows the opener, trimmed
  closed: boolean;
  doubtful: boolean;       // the opener is indented by 4 or more columns outside a list
  listed: boolean;         // the opener is in a list item, which ends an open fence where the item ends
}
export interface MarkdownText { lines: MarkdownLine[]; fences: Fence[] }

// the lines that front matter may have before its end
const FRONT_LINES = 200;
const INDENT = 4;          // columns of an indented code block, and of a tab

function splitLines(text: string): MarkdownLine[] {
  const lines: MarkdownLine[] = [];
  const ends = /\r\n|\n|\r/g;
  let start = text.startsWith('\uFEFF') ? 1 : 0;
  for (;;) {
    const end = ends.exec(text);
    lines.push({ kind: 'text', text: text.slice(start, end?.index), start });
    if (end === null) return lines;
    start = ends.lastIndex;
  }
}

// a key of the front matter, not indented, such as `title:`, `og:title:` or `"a key":`
const KEY = /^(?:"[^"]*"|'[^']*'|[\p{L}\p{N}_$@]\S*):(?:\s|$)/u;

// How many lines the front matter takes, its two marks included. Without a key between them, the marks are two
// thematic breaks around ordinary text.
function frontLines(lines: MarkdownLine[]): number {
  if (lines[0]!.text.trimEnd() !== '---') return 0;
  const end = lines.slice(1, FRONT_LINES + 1).findIndex(({ text }) => /^(?:---|\.\.\.)\s*$/.test(text));
  return end !== -1 && lines.slice(1, end + 1).some(({ text }) => KEY.test(text)) ? end + 2 : 0;
}

// what comes before the text of a line
interface Lead {
  quotes: number;          // `>` marks
  column: number;          // of the first list marker or else of the text; quote marks do not count
  items: number[];         // for each list marker, the column where the content of its item starts
  at: number;              // where the text starts, as a string index
}

const MARKER = /(?:[-*+]|\d{1,9}[.)])(?=[ \t])/y;

function leadOf(text: string): Lead {
  const items: number[] = [];
  let quotes = 0;
  let first: number | null = null;
  let column = 0;
  let at = 0;
  let marked = false;      // a list marker came last
  for (;;) {
    let gap = 0;
    for (; text[at] === ' ' || text[at] === '\t'; at += 1) gap += text[at] === '\t' ? INDENT : 1;
    // after a wider gap the item starts with indented code
    if (marked) items.push(column + (gap <= INDENT ? gap : 1));
    marked = false;
    column += gap;
    if (text[at] === '>') {
      quotes += 1;
      at += text[at + 1] === ' ' ? 2 : 1;
      continue;
    }
    first ??= column;
    MARKER.lastIndex = at;
    const marker = MARKER.exec(text)?.[0];
    if (marker === undefined) return { quotes, column: first, items, at };
    at += marker.length;
    column += marker.length;
    marked = true;
  }
}

// the text after up to `most` quote marks, and how many there were
function unquoted(text: string, most: number): { marks: number; rest: string } {
  const mark = /[ \t]*>/y;
  let marks = 0;
  let at = 0;
  while (marks < most && mark.test(text)) {
    marks += 1;
    at = mark.lastIndex;
  }
  return { marks, rest: text.slice(at) };
}

// The HTML blocks that no markdown is read in, and how each ends. A tag that closes itself opens none.
const COMMENT = { open: /^ {0,3}<!--/, close: /-->/g };
const REST_OF_LINE = /[^\S\r\n]*\S/y;     // more text on the same line
const RAW = [COMMENT, ...['pre', 'script', 'style', 'textarea'].map((name) => ({
  open: new RegExp(`^ {0,3}<${name}(?=[\\s>]|$)(?![^>]*/>)`, 'i'), close: new RegExp(`</${name}\\s*>`, 'gi'),
}))];

// The lines whose content is written with an indent and is no code for it: an open element, or a tab, a note or
// a footnote of the generators that have them.
const holds = (text: string): boolean =>
  /^(?:<[a-z]|={3}[+!]* "|!{3} |\?{3}\+? |\[\^)/i.test(text) && !/<\/|\/>/.test(text);

/** The lines of a markdown text by what they are, and its fences, open ones too. */
export function readMarkdown(text: string): MarkdownText {
  const lines = splitLines(text);
  const fences: Fence[] = [];
  const front = frontLines(lines);
  for (const line of lines.slice(0, front)) line.kind = 'front';

  let open: { fence: Fence; mark: string; quotes: number } | null = null;
  let block: { kind: 'raw' | 'text'; end: number } = { kind: 'raw', end: 0 };   // `end` is a string index
  const unended = new Set<RegExp>();     // of RAW, those with no end in the rest of the text
  const list: number[] = [];             // where the content of each open list item starts, outer ones first
  let apart = true;                      // the line before is blank or indented code
  // The column of the line that holds the indented ones after it, or -1. A text that is indented as a whole is no
  // code, so the start holds too.
  let holder = INDENT - 1;

  // the raw block that starts at a line, or null
  const blockAt = (line: MarkdownLine): typeof block | null => {
    const raw = RAW.find((each) => each.open.test(line.text));
    if (raw === undefined || unended.has(raw.close)) return null;
    raw.close.lastIndex = line.start + raw.open.exec(line.text)![0].length;
    if (!raw.close.test(text)) {
      unended.add(raw.close);
      return null;
    }
    const end = raw.close.lastIndex;
    REST_OF_LINE.lastIndex = end;
    // text after a comment is text, and `seenLines` finds the comment again
    return { kind: raw === COMMENT && REST_OF_LINE.test(text) ? 'text' : 'raw', end };
  };

  for (const [index, line] of lines.entries()) {
    if (index < front) continue;
    if (open !== null) {
      const { marks, rest } = unquoted(line.text, open.quotes);
      const end = rest.trim();
      if (open.quotes > 0 && marks === 0) {
        open.fence.closed = true;        // with its quote; the line itself is read below
        open = null;
      } else if (end.startsWith(open.mark) && end === end[0]!.repeat(end.length)) {
        line.kind = 'fence';
        open.fence.closed = true;
        open = null;
        continue;
      } else {
        line.kind = 'code';
        continue;
      }
    }
    if (line.start >= block.end) block = blockAt(line) ?? block;
    if (line.start < block.end) {
      line.kind = block.kind;
      apart = false;
      continue;
    }

    const lead = leadOf(line.text);
    const rest = line.text.slice(lead.at);
    const { column, items, quotes } = lead;
    if (rest.trim() === '' && items.length === 0) {
      apart = true;
      continue;
    }
    if (items.length === 0) while (list.length > 1 && list.at(-1)! > column) list.pop();

    const [, mark, info] = /^(`{3,}|~{3,})([^]*)$/.exec(rest) ?? [];
    const opens = mark !== undefined && !(mark[0] === '`' && info!.includes('`'));
    if (!opens && apart && holder === -1 && (list.length === 0 || items.length === 0)
      && column - (list.at(-1) ?? 0) >= INDENT) {
      line.kind = 'code';
      continue;                          // the next line can go on with the code
    }
    apart = false;

    if (items.length > 0) {
      while (list.length > 0 && list.at(-1)! > column) list.pop();
      for (const item of items) list.push(item);
    } else if (column === 0) {
      list.length = 0;
    }
    if (holds(rest)) holder = column;
    else if (column <= holder) holder = -1;

    if (opens) {
      line.kind = 'fence';
      const fence = {
        line: index + 1, info: info!.trim(), closed: false, doubtful: column >= INDENT && list.length === 0,
        listed: items.length > 0 || (list.length > 0 && column >= list[0]!),
      };
      fences.push(fence);
      open = { fence, mark, quotes };
    }
  }
  return { lines, fences };
}

const PROSE: ReadonlySet<MarkdownLine['kind']> = new Set(['text', 'raw', 'front']);
const proseOf = ({ lines }: MarkdownText): MarkdownLine[] =>
  lines.filter(({ kind, text }) => PROSE.has(kind) && text.trim() !== '');

/** The lines with text, trimmed, those of code left out. */
export const proseLines = (text: string): string[] => proseOf(readMarkdown(text)).map((line) => line.text.trim());

type Span = [from: number, to: number];

// `text` with spaces in place of the spans, which are in order and apart; its line ends stay
function blanked(text: string, spans: Span[]): string {
  let kept = '';
  let at = 0;
  for (const [from, to] of spans) {
    kept += text.slice(at, from) + text.slice(from, to).replace(/[^\n]/g, ' ');
    at = to;
  }
  return kept + text.slice(at);
}

// from each `open` to the next `close`; one that never closes is text
function between(text: string, open: RegExp, close: RegExp): Span[] {
  const spans: Span[] = [];
  open.lastIndex = 0;
  for (let start = open.exec(text); start !== null; start = open.exec(text)) {
    close.lastIndex = open.lastIndex;
    if (!close.test(text)) break;
    spans.push([start.index, close.lastIndex]);
    open.lastIndex = close.lastIndex;
  }
  return spans;
}

const comments = (text: string): Span[] => between(text, /<!--/g, /-->/g);
const scripts = (text: string): Span[] =>
  between(text, /<(?:script|style)(?=[\s>])/gi, /<\/(?:script|style)\s*>/gi);

// the code in a line: each run of backticks is paired with the next one of its length
function codeSpans(line: string): Span[] {
  const runs = [...line.matchAll(/`+/g)].map((run): Span => [run.index, run.index + run[0].length]);
  const lengthAt = (index: number): number => runs[index]![1] - runs[index]![0];
  const byLength = new Map<number, number[]>();   // the runs of a length, the last one first
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    const same = byLength.get(lengthAt(index));
    if (same === undefined) byLength.set(lengthAt(index), [index]);
    else same.push(index);
  }
  const spans: Span[] = [];
  for (let index = 0; index < runs.length; index += 1) {
    const same = byLength.get(lengthAt(index))!;
    while (same.length > 0 && same.at(-1)! <= index) same.pop();
    const close = same.pop();
    if (close === undefined) continue;
    spans.push([runs[index]![0], runs[close]![1]]);
    index = close;
  }
  return spans;
}

// `shown` is a line without its comments, and `markup` that without its code: positions in both are those in the line
interface Seen { line: MarkdownLine; shown: string; markup: string }

function seenLines({ lines }: MarkdownText): Seen[] {
  const text = lines.filter((line) => line.kind === 'text');
  const markup = text.map((line) => blanked(line.text, codeSpans(line.text))).join('\n');
  const hidden = comments(markup);
  const shown = blanked(text.map((line) => line.text).join('\n'), hidden).split('\n');
  const left = blanked(markup, hidden).split('\n');
  return text.map((line, index) => ({ line, shown: shown[index]!, markup: left[index]! }));
}

// `(address`, in angle brackets or with one level of parentheses, then white
// space or `)`. The two repeated alternatives start apart, so none backtracks far.
const ADDRESS = /\(\s*(?:<([^<>]*)>|((?:[^\s()]|\([^\s()]*\))+))(?=[\s)])/y;
// what follows the address: a title, if any, and `)`
const TITLE = /\s*(?:(?:"[^"]*"|'[^']*'|\([^()]*\))\s*)?\)/y;

interface Inline { open: number; close: number; end: number; image: boolean; address: string }   // `[`, `]` and after `)`

// the links and images of a line, by where they end
function inlineOf(line: string): Inline[] {
  const found: Inline[] = [];
  const opened: number[] = [];
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '[') opened.push(index);
    if (line[index] !== ']') continue;
    const open = opened.pop();
    if (open === undefined) continue;
    ADDRESS.lastIndex = index + 1;
    const match = ADDRESS.exec(line);
    const address = match?.[1] ?? match?.[2];
    if (!address) continue;
    TITLE.lastIndex = ADDRESS.lastIndex;
    const end = TITLE.test(line) ? TITLE.lastIndex : ADDRESS.lastIndex;
    found.push({ open, close: index, end, image: line[open - 1] === '!', address });
    index = end - 1;
  }
  return found;
}

// the outermost of spans that are given by where they end
function outermost(spans: Span[]): Span[] {
  const kept: Span[] = [];
  for (const span of spans) {
    while (kept.length > 0 && kept.at(-1)![0] >= span[0]) kept.pop();
    kept.push(span);
  }
  return kept;
}

export interface MarkdownLink {
  text: string;            // as written; the name of a reference, and '' for a bare address
  address: string;
  start: number;           // where the link starts in the source, as a string index
  form: 'inline' | 'reference' | 'bare' | 'html';
}

// `[name]: address`, with nothing after it but a title; `[^1]:` is a footnote
const DEFINITION = /^ {0,3}\[(?!\^)([^\]]+)\]:\s*(?:<([^<>]*)>|(\S+))(?=\s*$|\s+["'(])/;
const HTML_LINK = /<(a|img)(?=[\s/>])[^<>]*>/gi;
const HREF = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
// ends at white space, a bracket, a quote, the end of a table's cell, or East Asian punctuation
const BARE = /<(https?:\/\/[^\s<>]+)>|https?:\/\/[^\s<>()[\]"'|`\u3000-\u303F\uFF00-\uFF0F\uFF1A-\uFF1F]+/gi;
const SENTENCE_END = new Set('.,;:!?*_~');

// without the punctuation and emphasis marks that the sentence put at its end
function trimmedAddress(address: string): string {
  let end = address.length;
  while (SENTENCE_END.has(address[end - 1]!)) end -= 1;
  return address.slice(0, end);
}

function linksOfLine({ line, markup }: Seen): MarkdownLink[] {
  const definition = DEFINITION.exec(markup);
  if (definition !== null) {
    const [, name, bracketed, plain] = definition;
    const address = bracketed ?? plain!;
    return [{ text: name!, address, start: line.start + markup.indexOf('['), form: 'reference' }];
  }
  const found: MarkdownLink[] = [];
  const inline = inlineOf(markup);
  for (const { open, close, image, address } of inline) {
    if (!image) found.push({ text: line.text.slice(open + 1, close), address, start: line.start + open, form: 'inline' });
  }
  let left = blanked(markup, outermost(inline.map(({ open, end }) => [open, end])));

  const spans: Span[] = [];
  let close = 0;           // where the next `</a` is; past the line's end for none
  for (const tag of left.matchAll(HTML_LINK)) {
    const after = tag.index + tag[0].length;
    let end = after;
    if (tag[1]!.toLowerCase() === 'a') {
      if (close < after) {
        const next = left.slice(after).search(/<\/a\s*>/i);
        close = next === -1 ? Infinity : after + next;
      }
      const href = HREF.exec(tag[0]);
      const address = href?.[1] ?? href?.[2] ?? href?.[3];
      if (address !== undefined) {
        if (close !== Infinity) end = close;
        const text = line.text.slice(after, end);
        found.push({ text, address, start: line.start + tag.index, form: 'html' });
      }
    }
    if (tag.index >= (spans.at(-1)?.[1] ?? 0)) spans.push([tag.index, end]);
  }
  left = blanked(left, spans);

  for (const bare of left.matchAll(BARE)) {
    const address = bare[1] ?? trimmedAddress(bare[0]);
    if (!address.endsWith('://')) found.push({ text: '', address, start: line.start + bare.index, form: 'bare' });
  }
  return found.sort((one, other) => one.start - other.start);
}

/** The links of a markdown text in order, repeats kept. Those in code and comments, and images, are left out. */
export const linksOf = (markdown: MarkdownText): MarkdownLink[] => seenLines(markdown).flatMap(linksOfLine);

/** The addresses of `[text](address)`, in order, without repeats; images, code and comments are left out. */
export const markdownLinks = (text: string): string[] => [...new Set(
  linksOf(readMarkdown(text)).filter((link) => link.form === 'inline').map((link) => link.address),
)];

// a name without `:`, as `<https://a.test>` is no tag
const TAG = /<\/?([a-z][\w.-]*)(?=[\s/>])[^<>]*>/gi;
const LABELS = /\s(?:title|label|name|alt|description)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;

// a line without its markup, then the labels that its tags give
function plainLine(shown: string, markup: string): string {
  if (DEFINITION.test(markup)) return '';
  const cuts: Array<{ from: number; to: number; instead: string }> = [];
  for (const { open, close, end, image } of inlineOf(markup)) {
    cuts.push({ from: image ? open - 1 : open, to: open + 1, instead: '' }, { from: close, to: end, instead: '' });
  }
  const labels: string[] = [];
  for (const tag of markup.matchAll(TAG)) {
    const name = tag[1]!;
    const to = tag.index + tag[0].length;
    // a component is taken for a block
    cuts.push({ from: tag.index, to, instead: BLOCKS.has(name.toLowerCase()) || /^[A-Z]/.test(name) ? ' ' : '' });
    for (const label of shown.slice(tag.index, to).matchAll(LABELS)) labels.push(label[1] ?? label[2]!);
  }
  let text = '';
  let at = 0;
  for (const { from, to, instead } of cuts.sort((one, other) => one.from - other.from)) {
    if (from < at) continue;             // in an address
    text += shown.slice(at, from) + instead;
    at = to;
  }
  return [text + shown.slice(at), ...labels].join(' ');
}

/** What a reader sees of a markdown text, code included, line by line. */
export function plainText(markdown: MarkdownText): string {
  const plain = new Map(seenLines(markdown).map(({ line, shown, markup }) => [line, plainLine(shown, markup)]));
  const raw = markdown.lines.filter((line) => line.kind === 'raw');
  let html = raw.map((line) => line.text).join('\n');
  for (const hidden of [comments, scripts]) html = blanked(html, hidden(html));
  const shown = html.split('\n');
  for (const [index, line] of raw.entries()) plain.set(line, plainLine(shown[index]!, shown[index]!));
  return markdown.lines.map((line) => {
    if (line.kind === 'code') return line.text;
    return new TextNode(plain.get(line) ?? '').text;   // with its entities decoded
  }).join('\n');
}

/** Where the page says its markdown version is, or null when it says nothing that can be read. */
export function announcedMarkdown(page: Page): URL | null {
  const all = elements(pageHtml(page));
  const link = all.find((element) => tagOf(element) === 'link'
    && element.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('alternate')
    && element.getAttribute('type')?.split(';')[0]!.trim().toLowerCase() === 'text/markdown');
  const href = link?.getAttribute('href');
  if (!href) return null;
  const base = all.find((element) => tagOf(element) === 'base')?.getAttribute('href') ?? '';
  return URL.parse(href, URL.parse(base, page.response.finalUrl) ?? page.response.finalUrl);
}

export type MarkdownKind = 'typed' | 'untyped' | null;

const TYPED = ['text/markdown', 'text/x-markdown'];
// labels that a server gives a file whose kind it does not know
const UNTYPED = ['text/plain', 'text/html', 'application/octet-stream', ''];

/** Whether the response is markdown, and whether its media type says so. */
export function markdownKind(response: Fetched): MarkdownKind {
  if (response.status !== 200 || response.body.trim() === '' || isHtml(response)) return null;
  const type = typeOf(response);
  if (TYPED.includes(type)) return 'typed';
  if (!UNTYPED.includes(type)) return null;
  const start = proseOf(readMarkdown(response.body)).slice(0, 100);
  return start.some((line) => /^#{1,6} /.test(line.text.trim()))
    || linksOf({ lines: start, fences: [] }).some((link) => link.form === 'inline') ? 'untyped' : null;
}

/** The addresses that a page's markdown version is looked for at. */
export function markdownUrls(pageUrl: string): string[] {
  const url = new URL(pageUrl);
  url.search = '';
  url.hash = '';
  const path = url.pathname;
  let paths: string[];
  if (path.endsWith('/')) {
    paths = [`${path}index.md`, ...(path === '/' ? [] : [`${path.slice(0, -1)}.md`]), `${path}index.html.md`];
  } else if (/\.html?$/i.test(path)) {
    paths = [path.replace(/\.html?$/i, '.md'), `${path}.md`];
  } else {
    paths = [`${path}.md`, `${path}/index.md`];
  }
  return paths.map((each) => {
    url.pathname = each;
    return url.href;
  });
}

// throws for an answer that leaves open what is served there
function requireWhole(response: Fetched): void {
  requireAnswer(response);
  if (response.status === 200 && response.truncated) throw new Error(`${response.url} is larger than 5 MB`);
}

interface Answered { response: Fetched; kind: MarkdownKind }

function answered(response: Fetched): Answered {
  requireWhole(response);
  return { response, kind: markdownKind(response) };
}

/**
 * The answer to a request for `url`, which a page or a file of the site names, and whether it is
 * markdown. Throws when there is none to judge.
 */
export const markdownFrom = async (ctx: SiteContext, url: string, accept?: string, guessed?: true): Promise<Answered> =>
  answered(await readAddress(ctx, url, { page: true, guessed, accept, body: 'markdown' }));

/** A page of the run, asked for as markdown. */
export const negotiated = async (ctx: SiteContext, pageUrl: string): Promise<Answered> =>
  answered(await ctx.fetcher.get(pageUrl, { accept: 'text/markdown', body: 'markdown' }));

/** The answer at an address derived from that of a page, which nothing names. */
export const derived = (ctx: SiteContext, url: string): Promise<Answered> => markdownFrom(ctx, url, undefined, true);

/**
 * The first derived address that serves markdown, or null when each was
 * answered and none does. Throws when one could not be read and no later one
 * has markdown.
 */
export async function markdownAt(
  ctx: SiteContext, pageUrl: string,
): Promise<{ url: string; response: Fetched } | null> {
  let failed: { error: unknown } | undefined;
  for (const url of markdownUrls(pageUrl)) {
    try {
      const { response, kind } = await derived(ctx, url);
      if (kind !== null) return { url, response };
    } catch (error) {
      failed ??= { error };
    }
  }
  if (failed !== undefined) throw failed.error;
  return null;
}
