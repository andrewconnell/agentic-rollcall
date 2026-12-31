// A pointer to llms.txt is a link to a file of that name, or its path written
// out. The name alone says that there is one, and not where.
import { isEarly, type Check, type Finding, type SiteContext } from '../own/check.ts';
import { linksOf, type MarkdownText } from '../own/markdown.ts';
import { copyCheck } from '../own/markdown-copy.ts';
import { readLlmsTxt } from './llms-txt.ts';

export const PATH = /\/llms\.txt(?![\p{L}\p{N}_-])/iu;
export const NAME = /(?<![\p{L}\p{N}_/-])llms\.txt(?![\p{L}\p{N}_-])/iu;

/** Whether an address, as written or resolved, is that of a file named llms.txt. */
export const pointsToIndex = (address: string): boolean => /(?:^|\/)llms\.txt$/i.test(address.split(/[?#]/, 1)[0]!);

/** The skip of a site without an llms.txt, or null when it has one. */
export async function nothingToPointTo(ctx: SiteContext): Promise<Finding | null> {
  const { url, why } = await readLlmsTxt(ctx);
  return why === null ? null : { status: 'skip', message: `no llms.txt to point to: ${url} ${why}` };
}

// where the first pointer outside code starts, and whether code has one
function pointerIn(markdown: MarkdownText): { at: number; inCode: boolean } {
  let at = linksOf(markdown).find((link) => pointsToIndex(link.address))?.start ?? Infinity;
  let inCode = false;
  for (const { kind, text, start } of markdown.lines) {
    if (start >= at) break;
    const found = PATH.exec(text);
    if (found === null) continue;
    if (kind === 'code' || kind === 'fence') inCode = true;
    else at = Math.min(at, start + found.index);
  }
  return { at, inCode };
}

const copies = copyCheck('llms-txt-pointer-markdown', async ({ url, text, markdown }, ctx) => {
  const none = await nothingToPointTo(ctx);
  if (none !== null) return none;
  const { at, inCode } = pointerIn(markdown);
  if (at !== Infinity) {
    return isEarly(at, text.length)
      ? { status: 'pass', message: `${url} points to llms.txt near its start` }
      : { status: 'warn', message: `${url} points to llms.txt only after ${at} characters` };
  }
  if (inCode) return { status: 'warn', message: `${url} has /llms.txt only in code` };
  return NAME.test(text)
    ? { status: 'warn', message: `${url} names llms.txt, but gives no path or link to it` }
    : { status: 'fail', message: `${url} does not mention llms.txt` };
});

// without an llms.txt, no page's markdown is asked for
export const llmsTxtPointerMarkdown: Check = {
  ...copies,
  run: async (page, ctx) => (await nothingToPointTo(ctx)) ?? copies.run(page, ctx),
};
