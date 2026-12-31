// Polite on purpose: a few plain requests, one after another, and no more
// once the site has turned three of them away.
import { challengeOf } from '../own/access.ts';
import { cut, reasonOf, type Check, type SiteContext } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';

const REQUESTS = 10;
const ENOUGH = 3;          // interferences after which no request is made
const SILENCES = 2;        // requests without an answer after which no request is made

type Kind = 'challenged' | 'refused (403)' | 'rate limited (429)';
interface Seen { kind: Kind; what: string }

function interference(url: string, response: Fetched): Seen | null {
  const sign = challengeOf(response);
  if (sign !== null) return { kind: 'challenged', what: `${url} was answered with ${sign}` };
  if (response.status === 403) return { kind: 'refused (403)', what: `${url} answered 403` };
  if (response.status === 429) return { kind: 'rate limited (429)', what: `${url} answered 429` };
  return null;
}

// a request for a page that leads elsewhere would be repeated there too
const onSite = ({ finalUrl, redirects }: Fetched, site: string): boolean =>
  [finalUrl, ...redirects.map(({ to }) => to)].every((url) => new URL(url).origin === new URL(site).origin);

interface Tally { made: number; seen: Seen[]; silent: string[] }

// The pages on the site that can be read at first, or that a challenge stands in front of.
// The page checks share these requests.
async function readable(ctx: SiteContext, seen: Seen[]): Promise<string[]> {
  const pages: string[] = [];
  for (const url of ctx.pages.slice(0, REQUESTS)) {
    if (seen.length === ENOUGH) break;
    try {
      const response = await ctx.fetcher.get(url);
      if (!onSite(response, ctx.site)) continue;
      const sign = challengeOf(response);
      if (sign !== null) seen.push({ kind: 'challenged', what: `${url} was answered with ${sign}` });
      if (sign !== null || response.status < 400) pages.push(url);
    } catch {
      // a page that cannot be read at first says nothing about repeated requests
    }
  }
  return pages;
}

async function repeat(ctx: SiteContext, pages: string[], seen: Seen[]): Promise<Tally> {
  const silent: string[] = [];
  let made = 0;
  while (pages.length > 0 && made < REQUESTS && seen.length < ENOUGH && silent.length < SILENCES) {
    const url = pages[made % pages.length]!;
    made += 1;
    try {
      const response = await ctx.fetcher.get(url, { again: made });
      const found = interference(url, response);
      if (found !== null) seen.push(found);
      else if (response.status >= 500) silent.push(`${url} answered ${response.status}`);
    } catch (error) {
      silent.push(`${url}: ${reasonOf(error)}`);
    }
  }
  return { made, seen, silent };
}

function counts({ made, seen, silent }: Tally): string {
  const parts = (['challenged', 'refused (403)', 'rate limited (429)'] as const).flatMap((kind) => {
    const count = seen.filter((each) => each.kind === kind).length;
    return count === 0 ? [] : [`${count} ${kind}`];
  });
  if (silent.length > 0) parts.push(`${silent.length} without an answer`);
  const first = seen[0]?.what ?? silent[0];
  return `${made} repeated requests: ${parts.length === 0 ? 'all answered' : parts.join(', ')}`
    + (first === undefined ? '' : `; ${cut(first)}`);
}

export const noBotInterference: Check = {
  rule: 'no-bot-interference',
  judges: 'site',
  async run(ctx) {
    const seen: Seen[] = [];
    const pages = await readable(ctx, seen);
    if (pages.length === 0) {
      return { status: 'skip', message: `no page of ${ctx.pages.length} on ${ctx.site} could be read, and no challenge was seen` };
    }
    const tally = await repeat(ctx, pages, seen);
    const message = counts(tally);
    // 429 alone never fails: a client can see it and wait
    if (seen.length >= ENOUGH && seen.some((each) => each.kind !== 'rate limited (429)')) {
      return { status: 'fail', message };
    }
    if (seen.length > 0 || tally.silent.length >= SILENCES) return { status: 'warn', message };
    // one request without an answer can be chance, so it proves nothing either way
    if (tally.silent.length > 0) throw new Error(tally.silent[0]);
    return { status: 'pass', message };
  },
};
