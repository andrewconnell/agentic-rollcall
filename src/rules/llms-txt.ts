import { notTextFile, readFile, type Check, type SiteContext } from '../own/check.ts';

/** The site's llms.txt, and why there is none to read, or null when there is one. */
export async function readLlmsTxt(
  ctx: SiteContext,
): Promise<{ url: string; finalUrl: string; body: string; why: string | null }> {
  const response = await readFile(ctx, '/llms.txt');
  const { url, finalUrl, body } = response;
  return { url, finalUrl, body, why: notTextFile(response) ?? (body.trim() === '' ? 'is empty' : null) };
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
