// A redirect by the server is read by any client; one that a script or a
// <meta> makes is not.
import type { HTMLElement } from 'node-html-parser';
import { sameHostname } from '../own/access.ts';
import {
  cut, elements, isHidden, lengthOf, pageHtml, pageText, runs, scriptText, tagOf, type Check, type Finding,
} from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';

const ENOUGH = 200;        // characters of text that make a page more than a way to another
const SOON = 5;            // seconds up to which a refresh is a redirect

// one string literal; the alternatives of each repeat start apart, so none backtracks far
const LITERAL = String.raw`(?:"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|\x60[^\x60$\\]*\x60)`;
// an address that is only a fragment leaves the reader on the page
const ELSEWHERE = String.raw`(?!["'\x60]#)`;
const LOCATION = String.raw`(?:(?:window|document|self|top)\.)?location`;
// nothing that would make the literal only a part of the value
const END = String.raw`[ \t]*(?=;|\}|\r?\n(?!\s*[+.?\[(])|$)`;
const STATEMENT = `${LOCATION}(?:(?:\\.href)?\\s*=\\s*${ELSEWHERE}${LITERAL}${END}`
  + `|\\.(?:replace|assign)\\(\\s*${ELSEWHERE}${LITERAL}\\s*\\))`;
const PROLOGUE = /^\s*(?:(?:"use strict"|'use strict');?\s*)?/;
const AT_START = new RegExp(`^${STATEMENT}`);
const ANYWHERE = new RegExp(`(?<![\\w$.])${STATEMENT}`);

type Sends = 'surely' | 'maybe' | 'no';

function scriptSends(found: HTMLElement[]): Sends {
  const sources = found.filter((element) => runs(element) && !element.hasAttribute('src')).map(scriptText);
  if (sources.some((source) => AT_START.test(source.replace(PROLOGUE, '')))) return 'surely';
  return sources.some((source) => ANYWHERE.test(source)) ? 'maybe' : 'no';
}

// The address that a refresh soon sends the reader to, or null. One to the page itself reloads it.
function refreshOf(element: HTMLElement, page: string): string | null {
  if (tagOf(element) !== 'meta' || element.getAttribute('http-equiv')?.trim().toLowerCase() !== 'refresh') return null;
  const content = (element.getAttribute('content') ?? '').trim();
  const delay = /^(\d+(?:\.\d*)?|\.\d+)/.exec(content)?.[0];
  if (delay === undefined || Number(delay) > SOON) return null;
  const address = content.slice(delay.length).trim().replace(/^[;,]/, '').trim()
    .replace(/^url\s*=/i, '').trim().replace(/^["']|["']$/g, '');
  const to = address === '' ? null : URL.parse(address, page);
  if (to === null) return null;
  const from = new URL(page);
  from.hash = '';
  to.hash = '';
  return to.href === from.href ? null : to.href;
}

// the first hop to another hostname
const offHost = ({ redirects }: Fetched): Fetched['redirects'][number] | undefined =>
  redirects.find(({ from, to }) => !sameHostname(new URL(from).hostname, new URL(to).hostname));

const hopFound = ({ from, to, status }: Fetched['redirects'][number]): Finding => ({
  status: 'warn', message: `${from} redirects with ${status} to another hostname: ${cut(to)}`,
});

export const redirectsAreSimple: Check = {
  rule: 'redirects-are-simple',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const found = elements(root);
    const url = page.response.finalUrl;
    const refresh = found.map((element) => refreshOf(element, url)).find((each) => each !== null);
    const script = scriptSends(found);
    const thin = lengthOf(pageText(root, isHidden)) < ENOUGH;

    if (refresh !== undefined) {
      const message = `${url} has a meta refresh to ${cut(refresh)}`;
      return thin ? { status: 'fail', message: `${message} and little text` } : { status: 'warn', message };
    }
    if (thin && script === 'surely') {
      return { status: 'fail', message: `${url} has little text and a script that sends the reader on` };
    }
    const hop = offHost(page.response);
    if (hop !== undefined) return hopFound(hop);
    if (thin && script === 'maybe') {
      return { status: 'warn', message: `${url} has little text and a script that may send the reader on` };
    }
    return { status: 'pass', message: `${page.url} is reached without a detour through another hostname or a script` };
  },
  async judgeUnread(response, ctx) {
    const { unfollowed, finalUrl: from, status } = response;
    if (unfollowed !== undefined) {
      const next = offHost({ ...response, redirects: [...response.redirects, { from, to: unfollowed.to, status }] });
      return next === undefined ? null : hopFound(next);
    }
    if (response.redirects.length === 0 || new URL(response.finalUrl).origin === new URL(ctx.site).origin) return null;
    const hop = offHost(response);
    return hop === undefined
      ? { status: 'pass', message: `${response.url} redirects to ${cut(response.finalUrl)} under the same hostname` }
      : hopFound(hop);
  },
};
