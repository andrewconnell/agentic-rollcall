// What several checks read of markdown: its lines and links, whether a
// response is markdown, and where a page's markdown version would be.
import { isHtml, requireAnswer, typeOf, type SiteContext } from './check.ts';
import type { Fetched } from './fetcher.ts';

/** The lines with text, trimmed, those of fenced code left out. */
export function proseLines(text: string): string[] {
  const lines: string[] = [];
  let fence: string | null = null;
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    const marker = /^(```|~~~)/.exec(trimmed)?.[1];
    if (fence !== null) {
      if (marker === fence) fence = null;
    } else if (marker !== undefined) {
      fence = marker;
    } else if (trimmed !== '') {
      lines.push(trimmed);
    }
  }
  return lines;
}

// `(address`, in angle brackets or with one level of parentheses, then white
// space or `)`. The two repeated alternatives start apart, so none backtracks far.
const ADDRESS = /\(\s*(?:<([^<>]*)>|((?:[^\s()]|\([^\s()]*\))+))(?=[\s)])/y;

// the text without its HTML comments; one that never closes is text
function withoutComments(text: string): string {
  let kept = '';
  let from = 0;
  for (;;) {
    const open = text.indexOf('<!--', from);
    const close = open === -1 ? -1 : text.indexOf('-->', open + 4);
    if (close === -1) return kept + text.slice(from);
    kept += text.slice(from, open);
    from = close + 3;
  }
}

/** The addresses of `[text](address)`, in order, without repeats; images, code and comments are left out. */
export function markdownLinks(text: string): string[] {
  const found = new Set<string>();
  const prose = proseLines(text).map((line) => line.replace(/`[^`]*`/g, '')).join('\n');
  for (const line of withoutComments(prose).split('\n')) {
    const images: boolean[] = [];   // for each "[" still open, whether it starts an image
    for (let index = 0; index < line.length; index += 1) {
      if (line[index] === '[') {
        images.push(line[index - 1] === '!');
      } else if (line[index] === ']' && images.pop() === false) {
        ADDRESS.lastIndex = index + 1;
        const match = ADDRESS.exec(line);
        const address = match?.[1] ?? match?.[2];
        if (address) found.add(address);
      }
    }
  }
  return [...found];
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
  const start = proseLines(response.body).slice(0, 100);
  return start.some((line) => /^#{1,6} /.test(line)) || markdownLinks(start.join('\n')).length > 0
    ? 'untyped' : null;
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

/** The answer to a request for `url`, and whether it is markdown. Throws when there is none to judge. */
export async function markdownFrom(
  ctx: SiteContext, url: string, accept?: string,
): Promise<{ response: Fetched; kind: MarkdownKind }> {
  const response = await ctx.fetcher.get(url, { accept, body: 'markdown' });
  requireWhole(response);
  return { response, kind: markdownKind(response) };
}

/** The page asked for as markdown. */
export const negotiated = (ctx: SiteContext, pageUrl: string): Promise<{ response: Fetched; kind: MarkdownKind }> =>
  markdownFrom(ctx, pageUrl, 'text/markdown');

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
      const { response, kind } = await markdownFrom(ctx, url);
      if (kind !== null) return { url, response };
    } catch (error) {
      failed ??= { error };
    }
  }
  if (failed !== undefined) throw failed.error;
  return null;
}
