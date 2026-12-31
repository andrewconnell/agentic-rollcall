import { cut, isHtml, parseHtml, requireAnswer, typeOf, type Check, type SiteContext } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';
import { readAddress } from '../own/files.ts';
import { evenly, webAddresses } from '../own/links.ts';
import {
  announcedMarkdown, markdownAt, markdownFrom, markdownKind, markdownLinks,
} from '../own/markdown.ts';
import { readLlmsTxt } from './llms-txt.ts';

const TESTED = 50;
const PAGES_TRIED = 10;

// some servers answer such an address with 404 when it is asked for markdown
const FILE = /\.(md|mdx|txt)$/i;

// what an entry gives; null for what has no markdown version, or what another rule judges
type Gives = { kind: 'markdown' } | { kind: 'html'; response: Fetched } | null;

async function givenBy(ctx: SiteContext, link: string): Promise<Gives> {
  const plain = FILE.test(new URL(link).pathname);
  if (plain) {
    // the request that llms-txt-links-resolve makes too, which is enough for a file that says it is markdown
    const head = await readAddress(ctx, link, { page: true, body: false });
    requireAnswer(head);
    if (head.status !== 200) return null;
    if (/^text\/(x-)?markdown$/.test(typeOf(head))) return { kind: 'markdown' };
  }
  const { response } = await markdownFrom(ctx, link, plain ? undefined : 'text/markdown');
  if (markdownKind(response) !== null) return { kind: 'markdown' };
  return response.status === 200 && isHtml(response) ? { kind: 'html', response } : null;
}

// the markdown version that the page's own HTML announces on the site
async function announced(ctx: SiteContext, page: Fetched): Promise<string | null> {
  const url = announcedMarkdown({ url: page.url, response: page, html: parseHtml(page.body) });
  if (url?.origin !== new URL(ctx.site).origin) return null;
  return (await markdownFrom(ctx, url.href)).kind === null ? null : url.href;
}

// the first of the pages that has a markdown version, tried one after another
async function versionOf(ctx: SiteContext, pages: Fetched[]): Promise<{ page: string; url: string } | null> {
  let failed: { error: unknown } | undefined;
  for (const page of pages) {
    const places = [
      async () => (await markdownAt(ctx, page.finalUrl))?.url ?? null,
      () => announced(ctx, page),
    ];
    for (const ask of places) {
      try {
        const url = await ask();
        if (url !== null) return { page: page.finalUrl, url };
      } catch (error) {
        failed ??= { error };
      }
    }
  }
  if (failed !== undefined) throw failed.error;
  return null;
}

export const llmsTxtLinksMarkdown: Check = {
  rule: 'llms-txt-links-markdown',
  judges: 'site',
  async run(ctx) {
    const { url, finalUrl, body, why } = await readLlmsTxt(ctx);
    if (why !== null) return { status: 'skip', message: `no llms.txt to read: ${url} ${why}` };
    const { origin } = new URL(ctx.site);
    const links = webAddresses(markdownLinks(body), finalUrl).filter((link) => new URL(link).origin === origin);
    if (links.length === 0) return { status: 'skip', message: `${url} has no link on the site` };

    const tested = evenly(links, TESTED);
    // in the order of the links, whatever order the answers come in
    const answers = await Promise.allSettled(tested.map((link) => givenBy(ctx, link)));
    const given = answers.flatMap((answer) => (answer.status === 'fulfilled' && answer.value !== null ? [answer.value] : []));
    const unread = answers.flatMap((answer) => (answer.status === 'rejected' ? [answer.reason as unknown] : []));
    if (given.length === 0) {
      if (unread.length > 0) throw unread[0];
      return { status: 'skip', message: `${url} has no link on the site that leads to markdown or HTML` };
    }

    const markdown = given.filter((each) => each.kind === 'markdown').length;
    let message = `${url}: ${markdown} of ${given.length} links on the site give markdown`;
    if (tested.length < links.length) message += `; tested ${tested.length} of ${links.length}`;
    if (unread.length > 0) message += `; ${unread.length} could not be read`;
    // 90% or more, and 50% or more, in whole numbers
    if (markdown * 10 >= given.length * 9) return { status: 'pass', message };
    if (markdown * 2 >= given.length) return { status: 'warn', message };

    const pages = given.flatMap((each) => (each.kind === 'html' ? [each.response] : []));
    const version = await versionOf(ctx, evenly(pages, PAGES_TRIED));
    if (version !== null) {
      return { status: 'warn', message: `${message}, but ${cut(version.url)} is the markdown version of ${cut(version.page)}` };
    }
    return { status: 'fail', message: `${message}, and no markdown version was found for the HTML pages, such as ${cut(pages[0]!.finalUrl)}` };
  },
};
