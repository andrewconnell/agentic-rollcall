import { notTextFile, type Check, type SiteContext } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';
import { readFile } from '../own/files.ts';

/** The site's llms.txt, and why there is none to read, or null when there is one. */
export async function readLlmsTxt(
  ctx: SiteContext,
): Promise<Pick<Fetched, 'url' | 'finalUrl' | 'headers' | 'body'> & { why: string | null }> {
  const response = await readFile(ctx, '/llms.txt');
  const { url, finalUrl, headers, body } = response;
  return { url, finalUrl, headers, body, why: notTextFile(response) ?? (body.trim() === '' ? 'is empty' : null) };
}

export const llmsTxt: Check = {
  rule: 'llms-txt',
  judges: 'site',
  async run(ctx) {
    const { url, why } = await readLlmsTxt(ctx);
    return why === null
      ? { status: 'pass', message: `${url} is served` }
      : { status: 'fail', message: `${url} ${why}` };
  },
};
