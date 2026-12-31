// Only 404 and 410 make a link broken: a host that refuses or limits an
// automated client says nothing about whether the page exists.
import { cut, requireAnswer, type Check, type SiteContext } from '../own/check.ts';
import { readAddress } from '../own/files.ts';
import { evenly, webAddresses } from '../own/links.ts';
import { markdownLinks } from '../own/markdown.ts';
import { readLlmsTxt } from './llms-txt.ts';

const ON_SITE = 50;
const ELSEWHERE = 20;

interface Tested { judged: number; broken: string[]; unread: unknown[] }

async function test(ctx: SiteContext, links: string[]): Promise<Tested> {
  // in the order of the links, whatever order the answers come in
  const answers = await Promise.allSettled(links.map(async (link) => {
    const response = await readAddress(ctx, link, { page: true, body: false });
    requireAnswer(response);
    return { link, broken: response.status === 404 || response.status === 410 };
  }));
  const read = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []));
  return {
    judged: read.length,
    broken: read.filter((answer) => answer.broken).map((answer) => answer.link),
    unread: answers.flatMap((answer) => (answer.status === 'rejected' ? [answer.reason as unknown] : [])),
  };
}

export const llmsTxtLinksResolve: Check = {
  rule: 'llms-txt-links-resolve',
  judges: 'site',
  async run(ctx) {
    const { url, finalUrl, body, why } = await readLlmsTxt(ctx);
    if (why !== null) return { status: 'skip', message: `no llms.txt to read: ${url} ${why}` };
    const links = webAddresses(markdownLinks(body), finalUrl);
    if (links.length === 0) return { status: 'skip', message: `${url} has no http(s) link` };

    const { origin } = new URL(ctx.site);
    const own = links.filter((link) => new URL(link).origin === origin);
    const other = links.filter((link) => new URL(link).origin !== origin);
    const ownTested = evenly(own, ON_SITE);
    const otherTested = evenly(other, ELSEWHERE);
    const [site, elsewhere] = await Promise.all([test(ctx, ownTested), test(ctx, otherTested)]);
    const unread = [...site.unread, ...elsewhere.unread];
    if (site.judged + elsewhere.judged === 0) throw unread[0];

    const broken = [...site.broken, ...elsewhere.broken];
    let message = `${url}: ${site.broken.length} of ${site.judged} links on the site are broken (404 or 410), `
      + `and ${elsewhere.broken.length} of ${elsewhere.judged} to other sites`;
    if (broken.length > 0) message += `: ${broken.slice(0, 5).map(cut).join(', ')}`;
    if (ownTested.length < own.length || otherTested.length < other.length) {
      message += `; tested ${ownTested.length} of ${own.length} on the site `
        + `and ${otherTested.length} of ${other.length} elsewhere`;
    }
    if (unread.length > 0) message += `; ${unread.length} could not be read`;

    // 10% or more, in whole numbers
    if (site.broken.length > 0 && site.broken.length * 10 >= site.judged) return { status: 'fail', message };
    return { status: broken.length > 0 ? 'warn' : 'pass', message };
  },
};
