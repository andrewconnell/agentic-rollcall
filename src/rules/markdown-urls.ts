import { cut, elements, pageHtml, tagOf, type Check, type Page } from '../own/check.ts';
import { markdownAt, markdownFrom, markdownUrls } from '../own/markdown.ts';

/** Where the page says its markdown version is, or null when it says nothing that can be read. */
function announced(page: Page): URL | null {
  const all = elements(pageHtml(page));
  const link = all.find((element) => tagOf(element) === 'link'
    && element.getAttribute('rel')?.toLowerCase().split(/\s+/).includes('alternate')
    && element.getAttribute('type')?.split(';')[0]!.trim().toLowerCase() === 'text/markdown');
  const href = link?.getAttribute('href');
  if (!href) return null;
  const base = all.find((element) => tagOf(element) === 'base')?.getAttribute('href') ?? '';
  return URL.parse(href, URL.parse(base, page.response.finalUrl) ?? page.response.finalUrl);
}

export const markdownUrlsCheck: Check = {
  rule: 'markdown-urls',
  judges: 'page',
  async run(page, ctx) {
    const url = page.response.finalUrl;
    const found = await markdownAt(ctx, url);
    if (found !== null) return { status: 'pass', message: `${found.url} is the markdown version` };
    const link = announced(page);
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
