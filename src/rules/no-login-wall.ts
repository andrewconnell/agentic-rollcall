import type { HTMLElement } from 'node-html-parser';
import { gateOf, type Gate } from '../own/access.ts';
import { isHtml, pageHtml, parseHtml, type Check, type Finding } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';

const STATUS: Record<Gate['kind'], Finding['status']> = { gated: 'fail', maybe: 'warn', 'sign-in-page': 'skip' };

function judged(url: string, response: Fetched, root: HTMLElement | null): Finding | null {
  const gate = gateOf(url, response, root);
  return gate === null ? null : { status: STATUS[gate.kind], message: gate.why };
}

export const noLoginWall: Check = {
  rule: 'no-login-wall',
  judges: 'page',
  async run(page) {
    return judged(page.url, page.response, pageHtml(page))
      ?? { status: 'pass', message: `${page.url} opens without a login` };
  },
  async judgeUnread(response, ctx) {
    const elsewhere = new URL(response.finalUrl).origin !== new URL(ctx.site).origin;
    if (response.unfollowed === undefined && !elsewhere && response.status !== 401 && response.status !== 403) return null;
    return judged(response.url, response, isHtml(response) ? parseHtml(response.body) : null);
  },
};
