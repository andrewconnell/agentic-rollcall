import { cut, type Check } from '../own/check.ts';
import { announcedMarkdown, markdownAt, markdownFrom, markdownUrls } from '../own/markdown.ts';

export const markdownUrlsCheck: Check = {
  rule: 'markdown-urls',
  judges: 'page',
  async run(page, ctx) {
    const url = page.response.finalUrl;
    const found = await markdownAt(ctx, url);
    if (found !== null) return { status: 'pass', message: `${found.url} is the markdown version` };
    const link = announcedMarkdown(page);
    // only the site itself is asked
    if (link?.origin === new URL(ctx.site).origin && (await markdownFrom(ctx, link.href)).kind !== null) {
      return { status: 'warn', message: `no markdown address can be derived from ${url}; the page links to ${cut(link.href)}` };
    }
    return {
      status: 'fail',
      message: `no markdown version at an address derived from ${url}, such as ${markdownUrls(url)[0]}`,
    };
  },
};
