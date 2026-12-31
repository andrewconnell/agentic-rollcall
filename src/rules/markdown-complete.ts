// Signs that a markdown page is one part of a longer one, and whether the next
// part can be had from it.
import { sameHostname } from '../own/access.ts';
import { cut, isEarly, type Finding, type SiteContext } from '../own/check.ts';
import { readLinkHeader } from '../own/link-header.ts';
import { linksOf, markdownFrom, type MarkdownText } from '../own/markdown.ts';
import { copyCheck, type MarkdownCopy } from '../own/markdown-copy.ts';

// what a path can end in without naming another document
const ENDING = /(?:\/|\/index|\.(?:mdx?|html?)|\/page\/\d+)$/i;
const ENDINGS = 6;                 // as many as are taken off one path
const NUMBERED = /\/page\/(\d+)(?=\/|\.[a-z]+$|$)/i;
const CURSORS = ['cursor', 'after', 'page_token', 'pageToken'];

function documentOf({ pathname }: URL): string {
  let path = pathname;
  for (let taken = 0; taken < ENDINGS; taken += 1) path = path.replace(ENDING, '');
  return path;
}

const numberOf = (value: string | null | undefined, none: number): number =>
  (value && /^\d+$/.test(value) ? Number(value) : none);

const pageOf = ({ pathname, searchParams }: URL): number =>
  numberOf(searchParams.get('page') ?? searchParams.get('p') ?? NUMBERED.exec(pathname)?.[1], 1);

const offsetOf = ({ searchParams }: URL): number =>
  numberOf(searchParams.get('offset') ?? searchParams.get('start') ?? searchParams.get('skip'), 0);

// whether `target` is a later part than `own`
const isFurther = (target: URL, own: URL): boolean => pageOf(target) > pageOf(own) || offsetOf(target) > offsetOf(own)
  || CURSORS.some((name) => {
    const value = target.searchParams.get(name);
    return value !== null && value !== own.searchParams.get(name);
  });

interface Next { url: URL; from: 'early' | 'late' | 'header' }   // `early`: in the text, early and in full

export function nextPart({ url, response, text, markdown }: MarkdownCopy, pageUrl: string): Next | null {
  const own = new URL(url);
  const documents = new Set([documentOf(own), documentOf(new URL(pageUrl))]);
  const partAt = (address: string): URL | null => {
    const target = URL.parse(address, own);
    if (target === null || !/^https?:$/.test(target.protocol) || !sameHostname(target.hostname, own.hostname)
      || !documents.has(documentOf(target)) || !isFurther(target, own)) return null;
    target.hash = '';
    return target;
  };
  for (const { address, start } of linksOf(markdown)) {
    const target = partAt(address);
    if (target !== null) {
      const early = /^https?:\/\//i.test(address) && isEarly(start, text.length);
      return { url: target, from: early ? 'early' : 'late' };
    }
  }
  for (const { target, rels } of readLinkHeader(response.headers.get('link') ?? '')) {
    const next = rels.includes('next') ? partAt(target) : null;
    if (next !== null) return { url: next, from: 'header' };
  }
  return null;
}

async function follow({ url, text }: MarkdownCopy, next: Next, ctx: SiteContext): Promise<Finding> {
  const link = `${url} links its next part at ${cut(next.url.href)}`;
  const accept = /\.mdx?$/i.test(next.url.pathname) ? undefined : 'text/markdown';
  const { response, kind } = await markdownFrom(ctx, next.url.href, accept);
  const { status, body } = response;
  if (status === 404 || status === 410) return { status: 'fail', message: `${link}, which answers ${status}` };
  if (status === 200 && body.trim() === '') return { status: 'fail', message: `${link}, which answers with an empty body` };
  if (kind === null || body === text) {
    return { status: 'warn', message: `${link}, which answers ${status} and not the next part in markdown` };
  }
  if (next.from === 'early') return { status: 'pass', message: `${link}, which is markdown` };
  const where = next.from === 'header' ? 'only in the Link header' : 'only as a relative or late link';
  return { status: 'warn', message: `${link}, ${where}` };
}

// "Page 1 of 5" and "Showing 1-10 of 50" at the start of a line, after marks and one word with a colon
const COUNT = '(\\d[\\d,]*)';
const THINGS = '(?:(?:results|items|entries)\\s+)?';
const SIGN = new RegExp(
  '^[>#*_|\\-\\s]*(?:[^\\s:]{1,30}:[*_\\s]*)?(?:'
  + `page\\s+${COUNT}\\s+of\\s+${COUNT}`
  + `|(?:showing|displaying)\\s+${THINGS}(?:the\\s+first\\s+|\\d[\\d,]*\\s*(?:-|–|to)\\s*)?${COUNT}\\s+${THINGS}of\\s+${COUNT}`
  + ')', 'i',
);

const count = (digits: string): number => Number(digits.replaceAll(',', ''));

// the first line that says there is more than it shows
function signOf({ lines }: MarkdownText): { line: number; text: string } | null {
  for (const [index, { kind, text }] of lines.entries()) {
    const found = kind === 'text' ? SIGN.exec(text) : null;
    if (found === null) continue;
    const [, page, pages, shown, all] = found;
    if (count(page ?? shown!) < count(pages ?? all!)) return { line: index + 1, text: text.trim() };
  }
  return null;
}

export const markdownComplete = copyCheck('markdown-complete', (copy, ctx, pageUrl) => {
  const next = nextPart(copy, pageUrl);
  if (next !== null) return follow(copy, next, ctx);
  const sign = signOf(copy.markdown);
  return sign === null
    ? { status: 'pass', message: `${copy.url} shows no sign that a part is missing` }
    : {
      status: 'warn',
      message: `${copy.url} says at line ${sign.line} that there is more, and links no next part: ${cut(sign.text)}`,
    };
});
