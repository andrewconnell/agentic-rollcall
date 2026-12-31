import { gateOf } from '../own/access.ts';
import { parseHtml, requireAnswer, type Check, type SiteContext } from '../own/check.ts';
import { markdownAt, negotiated } from '../own/markdown.ts';
import { readLlmsTxt } from './llms-txt.ts';

const TESTED = 10;

// the pages of the run that need a login, one request after another
async function gatedPages(ctx: SiteContext): Promise<Array<{ url: string; sure: boolean }>> {
  const gated: Array<{ url: string; sure: boolean }> = [];
  const unread: unknown[] = [];
  for (const url of ctx.pages) {
    try {
      const response = await ctx.fetcher.get(url);
      requireAnswer(response);
      // only a redirect and a password field make a page of this status gated
      const root = response.redirects.length > 0 && /password/i.test(response.body)
        ? parseHtml(response.body) : null;
      const gate = gateOf(url, response, root);
      if (gate?.kind === 'gated' || gate?.sent) gated.push({ url, sure: gate.kind === 'gated' });
    } catch (error) {
      unread.push(error);
    }
  }
  if (unread.length === ctx.pages.length) throw unread[0];
  return gated;
}

const hasMarkdown = async (ctx: SiteContext, url: string): Promise<boolean> =>
  await markdownAt(ctx, url) !== null || (await negotiated(ctx, url)).kind !== null;

export const loginWallAlternative: Check = {
  rule: 'login-wall-alternative',
  judges: 'site',
  async run(ctx) {
    const gated = await gatedPages(ctx);
    if (gated.length === 0) return { status: 'skip', message: `none of ${ctx.pages.length} pages is behind a login` };

    const tested = gated.slice(0, TESTED);
    let found = 0;
    const unread: unknown[] = [];
    for (const { url } of tested) {
      try {
        if (await hasMarkdown(ctx, url)) found += 1;
      } catch (error) {
        unread.push(error);
      }
    }
    if (unread.length === tested.length) throw unread[0];

    const message = `${found} of ${tested.length} pages behind a login have a markdown version, such as of ${tested[0]!.url}`;
    if (found === tested.length) return { status: 'pass', message };
    if (found > 0) return { status: 'warn', message };
    const llms = await readLlmsTxt(ctx);
    if (llms.why === null) return { status: 'warn', message: `${message}; ${llms.url} is served` };
    // a page that could not be read may be the one with markdown
    if (unread.length > 0) throw unread[0];
    // a sign-in that was not asked is known by its address alone
    return { status: tested.some(({ sure }) => sure) ? 'fail' : 'warn', message: `${message}; ${llms.url} ${llms.why}` };
  },
};
