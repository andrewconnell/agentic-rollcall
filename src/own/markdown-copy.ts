// The markdown version of a page, found and read once for all the checks that
// judge it.
import { MISSING_PATH, type Check, type Finding, type Page, type SiteContext } from './check.ts';
import type { Fetched } from './fetcher.ts';
import { readAddress } from './files.ts';
import {
  announcedMarkdown, derived, markdownFrom, markdownKind, markdownUrls, negotiated, readMarkdown,
  type MarkdownKind, type MarkdownText,
} from './markdown.ts';

export interface MarkdownCopy { url: string; response: Fetched; text: string; markdown: MarkdownText }   // `url` is the final one

const copyOf = (response: Fetched): MarkdownCopy => ({
  url: response.finalUrl, response, text: response.body, markdown: readMarkdown(response.body),
});

// a longer text is a page, whatever its title says
const NOTICE_LENGTH = 2_000;

/** True for a short text that says in its title that there is no such page. */
function saysNotFound({ text, markdown }: MarkdownCopy): boolean {
  if (text.length >= NOTICE_LENGTH) return false;
  const heading = markdown.lines.find((line) => line.kind === 'text' && /^ {0,3}#{1,6}\s/.test(line.text));
  const title = heading?.text.replace(/^[\s#]+|[\s#.!]+$/g, '') ?? '';
  return /^(?:error )?404\b|\bnot found$/i.test(title);
}

// what the site answers with status 200 for a markdown file that no site has; the fetcher asks once for the run
export async function missingBody(ctx: SiteContext): Promise<string | null> {
  try {
    const { status, body } = await readAddress(ctx, `${MISSING_PATH}.md`, { page: true, guessed: true, body: 'markdown' });
    return status === 200 ? body : null;
  } catch {
    return null;                    // nothing to compare with
  }
}

async function find(page: Page, ctx: SiteContext): Promise<MarkdownCopy | null> {
  const { finalUrl } = page.response;
  const announced = announcedMarkdown(page);
  const places: Array<() => Promise<{ response: Fetched; kind: MarkdownKind }>> = [
    ...markdownUrls(finalUrl).map((url) => () => derived(ctx, url)),
    () => negotiated(ctx, finalUrl),
  ];
  // only the site itself is asked
  if (announced?.origin === new URL(ctx.site).origin) places.push(() => markdownFrom(ctx, announced.href));

  let failed: { error: unknown } | undefined;
  for (const ask of places) {
    try {
      const { response, kind } = await ask();
      if (kind === null) continue;
      const copy = copyOf(response);
      if (!saysNotFound(copy) && copy.text !== await missingBody(ctx)) return copy;
    } catch (error) {
      failed ??= { error };
    }
  }
  if (failed !== undefined) throw failed.error;
  return null;
}

// by page, which the engine drops when its checks are done
const copies = new WeakMap<Page, Promise<MarkdownCopy | null>>();

/**
 * The markdown version of a page, or null when each place for one was answered and none has it. Throws when a place
 * could not be read and no later one has it.
 */
export function markdownCopy(page: Page, ctx: SiteContext): Promise<MarkdownCopy | null> {
  const known = copies.get(page) ?? find(page, ctx);
  copies.set(page, known);
  return known;
}

/** A page check that judges the markdown version of a page, or a listed page that is markdown itself. */
export function copyCheck(
  rule: string, judge: (copy: MarkdownCopy, ctx: SiteContext, pageUrl: string) => Finding | Promise<Finding>,
): Check & { judges: 'page' } {
  return {
    rule,
    judges: 'page',
    async run(page, ctx) {
      const url = page.response.finalUrl;
      const copy = await markdownCopy(page, ctx);
      return copy === null ? { status: 'skip', message: `${url} has no markdown version` } : judge(copy, ctx, url);
    },
    async judgeUnread(response, ctx) {
      const own = new URL(response.finalUrl).origin === new URL(ctx.site).origin;
      return own && !response.truncated && markdownKind(response) !== null
        ? judge(copyOf(response), ctx, response.finalUrl) : null;
    },
  };
}
