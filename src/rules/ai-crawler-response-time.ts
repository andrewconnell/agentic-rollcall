// The time depends on where the scan runs, and the other checks of the run load
// the same server. So the fastest try counts, and a slow page only warns.
import { challengeOf, samePage } from '../own/access.ts';
import { reasonOf, requireAnswer, type Check, type SiteContext } from '../own/check.ts';
import type { FetchVariant } from '../own/fetcher.ts';
import { readHops } from '../own/files.ts';
import { evenly } from '../own/links.ts';
import { refusalOfHop } from '../own/refusal.ts';
import { allows, readRobots, rulesFor, type AgentRules } from '../own/robots.ts';
import { BOT } from './bot-http-access.ts';

const PAGES = 5;
const TRIES = 3;
const HOPS = 2;            // redirects followed in one try, so 45 requests in all
const SLOW_MS = 1800;      // where the rule's reference starts to call the time poor

const mayFetch = (rules: AgentRules, { pathname, search }: URL): boolean => allows(rules, pathname + search);

// the fastest try, null for a page that the crawler does not get
type Timed = { url: string; ms: number | null } | { error: unknown };

async function timeOf(url: string, rules: AgentRules, ctx: SiteContext): Promise<Timed> {
  const { origin } = new URL(ctx.site);
  // a crawler's name is not sent to another site, nor to an address that the crawler would not ask
  let before = new URL(url);
  const refusal = (at: URL, hop: number): string | null => {
    const from = before;
    before = at;
    if (hop === 0) return null;
    if (hop > HOPS || at.origin !== origin || !mayFetch(rules, at)) return 'it is no page to time';
    return samePage(from, at) ? null : refusalOfHop(at)?.why ?? null;
  };
  let fastest: number | null = null;
  for (let again = 1; again <= TRIES; again += 1) {
    try {
      // bot-http-access asks for the home page in this way, so the two share that request
      const variant: FetchVariant = url === ctx.site && again === 1
        ? { userAgent: BOT } : { userAgent: BOT, again, body: false };
      const answer = await readHops(ctx, new URL(url), variant, refusal);
      // a redirect that is not followed, a refusal or a challenge can be quicker than the page, so it is no time
      if ('why' in answer) break;
      requireAnswer(answer, BOT);
      if (answer.status >= 300 || challengeOf(answer) !== null) break;
      fastest = Math.min(fastest ?? Infinity, Math.round(answer.waited));
    } catch (error) {
      if (fastest === null) return { error };
      break;
    }
    if (fastest <= SLOW_MS) break;
  }
  return { url, ms: fastest };
}

export const aiCrawlerResponseTime: Check = {
  rule: 'ai-crawler-response-time',
  judges: 'site',
  async run(ctx) {
    const { url: file, robots } = await readRobots(ctx);
    const rules = rulesFor(robots, BOT);
    const chosen = evenly(ctx.pages, PAGES);
    // the time says nothing where the crawler never comes
    const pages = chosen.filter((url) => mayFetch(rules, new URL(url)));
    if (pages.length === 0) {
      return { status: 'skip', message: `${file} does not allow ${BOT} to fetch any of the ${chosen.length} tested pages` };
    }
    const timed: Array<{ url: string; ms: number }> = [];
    const unread: unknown[] = [];
    // one after another, so that the check does not slow what it measures
    for (const page of pages) {
      const found = await timeOf(page, rules, ctx);
      if ('error' in found) unread.push(found.error);
      else if (found.ms !== null) timed.push({ url: found.url, ms: found.ms });
    }
    if (timed.length === 0) {
      if (unread.length > 0) throw unread[0];
      return { status: 'skip', message: `none of the ${pages.length} tested pages answered ${BOT} with a page` };
    }
    const slow = timed.filter(({ ms }) => ms > SLOW_MS).length;
    const slowest = timed.reduce((worst, next) => (next.ms > worst.ms ? next : worst));
    const count = `on ${slow === 0 ? timed.length : slow} of ${timed.length} tested pages`;
    const found = slow === 0 ? `began within ${SLOW_MS} ms` : `took more than ${SLOW_MS} ms to begin`;
    return {
      status: slow === 0 ? 'pass' : 'warn',
      message: `the answer to ${BOT} ${found} ${count}, as measured from the machine of this scan; `
        + `the slowest was ${slowest.url} with ${slowest.ms} ms`
        + (unread.length === 0 ? '' : `; ${unread.length} more could not be read: ${reasonOf(unread[0])}`),
    };
  },
};
