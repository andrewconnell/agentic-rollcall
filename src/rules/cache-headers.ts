import { RANK } from '../adapters/shared.ts';
import { headerAsFound, type Check, type Finding, type SiteContext } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';
import { readLlmsTxt } from './llms-txt.ts';

const SOON = 3600;         // seconds that a copy may be used and still count as current
const DAY = 86_400;

// the directives of Cache-Control, their names in lower case
function directives(headers: Headers): Map<string, string> {
  return new Map((headers.get('cache-control') ?? '').split(',').map((part) => {
    const [name, value = ''] = part.split('=', 2);
    return [name!.trim().toLowerCase(), value.trim().replace(/^"|"$/g, '')];
  }));
}

// a value that is no number of seconds makes the copy stale at once
const seconds = (value: string): number => (/^\d+$/.test(value) ? Number(value) : 0);

// how long a cache may use its copy, in seconds, or null when the headers do not say
function lifetimeOf(headers: Headers, found: Map<string, string>): number | null {
  const maxAge = found.get('max-age');
  if (maxAge !== undefined) return seconds(maxAge);
  const expires = headers.get('expires');
  if (expires === null) return null;
  const sent = Date.parse(headers.get('date') ?? '');
  const left = (Date.parse(expires) - (Number.isNaN(sent) ? Date.now() : sent)) / 1000;
  return Number.isNaN(left) ? 0 : left;
}

function judged({ finalUrl, headers }: Pick<Fetched, 'finalUrl' | 'headers'>): Finding {
  const found = directives(headers);
  const lifetime = lifetimeOf(headers, found);
  const validator = headers.has('etag') || headers.has('last-modified');
  const sent = ['cache-control', 'expires'].flatMap((name) => {
    const value = headers.get(name);
    return value === null ? [] : [headerAsFound(name, value)];
  });
  const message = `${finalUrl} sends ${sent.length === 0 ? 'no caching headers' : sent.join('; ')}`
    + `${validator ? ', with' : ', without'} an ETag or Last-Modified header`;
  const revalidated = found.has('no-cache') || found.has('no-store');
  if (!revalidated) {
    if (lifetime === null) return { status: validator ? shared(found) : 'warn', message };
    if (lifetime > DAY) return { status: validator ? 'warn' : 'fail', message };
    if (lifetime > SOON) return { status: 'warn', message };
  }
  return { status: shared(found), message };
}

// a shared cache can keep the old copy for longer than a browser does, unless
// it has to ask before each use or must keep none (RFC 9111)
const shared = (found: Map<string, string>): 'pass' | 'warn' =>
  (!['no-cache', 'no-store', 'private'].some((name) => found.has(name))
    && seconds(found.get('s-maxage') ?? '') > DAY ? 'warn' : 'pass');

// the finding on llms.txt, or null when there is none to read
async function onLlmsTxt(ctx: SiteContext): Promise<Finding | null> {
  try {
    const { why } = await readLlmsTxt(ctx);
    return why === null ? judged(await ctx.fetcher.get(new URL('/llms.txt', ctx.site).href)) : null;
  } catch {
    return null;   // the llms-txt checks report a file that cannot be read
  }
}

export const cacheHeaders: Check = {
  rule: 'cache-headers',
  judges: 'page',
  async run(page, ctx) {
    const own = judged(page.response);
    // once for the run, on the first page, as a page check has no place for the site
    const llms = page.url === ctx.pages[0] ? await onLlmsTxt(ctx) : null;
    return llms !== null && RANK[llms.status] > RANK[own.status] ? llms : own;
  },
};
