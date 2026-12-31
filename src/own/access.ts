// What several checks read of access to a page: whether it asks for a login,
// and whether bot protection answered in its place.
import type { HTMLElement } from 'node-html-parser';
import { cut, elements, isHidden, lengthOf, pageText, tagOf } from './check.ts';
import type { Fetched } from './fetcher.ts';
import { startsSignIn } from './refusal.ts';

// `sent`: only likely, as the page leads to an address that is surely a sign-in but was not asked
export type Gate = { kind: 'gated' | 'maybe' | 'sign-in-page'; why: string; sent?: true };

const SIGN_IN_PATHS = new Set([
  'login', 'log-in', 'signin', 'sign-in', 'sign_in', 'sso', 'wp-login', 'register', 'signup', 'sign-up',
  'forgot-password', 'reset-password',
]);
const SIGN_IN_DOMAINS = [
  'okta.com', 'oktapreview.com', 'auth0.com', 'onelogin.com', 'pingone.com', 'login.microsoftonline.com',
  'b2clogin.com', 'accounts.google.com', 'login.salesforce.com',
];
const SIGN_IN_LABELS = new Set(['login', 'signin', 'sso', 'idp', 'auth']);
const ENOUGH = 200;        // characters of text that make a page more than its sign-in form
// what a sign-in form does not hold: a form around one of them is around the page
const PAGE_PARTS = new Set(['main', 'nav', 'article', 'header', 'footer', 'h1']);

/** A hostname in lower case, without a leading `www.`. */
export const bare = (hostname: string): string => hostname.toLowerCase().replace(/^www\./, '');

/** Whether two hostnames are the same, without letter case and a leading `www.`. */
export const sameHostname = (a: string, b: string): boolean => bare(a) === bare(b);

const signInPath = ({ pathname }: URL): boolean =>
  pathname.toLowerCase().split('/').some((segment) => SIGN_IN_PATHS.has(segment.replace(/\.[^.]*$/, '')));

const signInHost = ({ hostname }: URL): boolean =>
  SIGN_IN_DOMAINS.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))
  || SIGN_IN_LABELS.has(hostname.split('.')[0]!);

// the same page under another scheme, port, `www.` or closing slash
export const samePage = (a: URL, b: URL): boolean => sameHostname(a.hostname, b.hostname)
  && a.pathname.replace(/\/$/, '') === b.pathname.replace(/\/$/, '') && a.search === b.search;

// an inline style that shows nothing of the element, such as that of a closed dialog
const UNSHOWN = /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)/i;

const unseen = (element: HTMLElement): boolean =>
  isHidden(element) || UNSHOWN.test(element.getAttribute('style') ?? '');

const hasPassword = (root: HTMLElement): boolean => elements(root, unseen).some((element) =>
  tagOf(element) === 'input' && element.getAttribute('type')?.trim().toLowerCase() === 'password');

// The characters of text outside forms. Some sites put the whole page in one
// form, so a form that holds a part of a page counts as text.
function textBesideForms(root: HTMLElement): number {
  const wrappers = new Set<HTMLElement>();
  // children before their parents, so that each element is looked at once
  for (const element of elements(root, unseen).reverse()) {
    if (PAGE_PARTS.has(tagOf(element)) || wrappers.has(element)) wrappers.add(element.parentNode!);
  }
  return lengthOf(pageText(root, (element) =>
    unseen(element) || (tagOf(element) === 'form' && !wrappers.has(element))));
}

/**
 * Whether the page at `asked` needs a login, going by the answer to it and its
 * tree, or null when it is open. `root` is null when the body was not parsed.
 */
export function gateOf(asked: string, response: Fetched, root: HTMLElement | null): Gate | null {
  const from = new URL(asked);
  const to = new URL(response.finalUrl);
  if (signInPath(from) || signInHost(from)) return { kind: 'sign-in-page', why: `${asked} is a sign-in page` };
  if (response.status === 401) return { kind: 'gated', why: `${asked} answered 401` };
  if (response.status === 403) {
    return { kind: 'maybe', why: `${asked} answered 403, as for a login or for bot protection` };
  }
  const { unfollowed } = response;
  if (unfollowed !== undefined) {
    const next = new URL(unfollowed.to);
    if (!unfollowed.signIn) return null;
    const surely = signInPath(next) || signInHost(next) || startsSignIn(next);
    return { kind: 'maybe', why: `${asked} redirects to ${cut(unfollowed.to)}, a sign-in address`, ...(surely && { sent: true }) };
  }
  const redirected = response.redirects.length > 0 && !samePage(from, to);
  const sent = `${asked} redirects to ${cut(response.finalUrl)}`;
  if (redirected && signInHost(to) && to.hostname !== from.hostname) {
    return { kind: 'gated', why: `${sent}, on a sign-in host` };
  }
  const password = root !== null && hasPassword(root);
  if (redirected) {
    if (!password) return signInPath(to) ? { kind: 'maybe', why: `${sent}, a sign-in address` } : null;
    if (signInPath(to)) return { kind: 'gated', why: `${sent}, a sign-in page` };
    // a home page that sends its reader to `/en/` can be this short beside a login dialog
    return textBesideForms(root) < ENOUGH ? { kind: 'maybe', why: `${sent}, which has little but a sign-in form` } : null;
  }
  return password && textBesideForms(root) < ENOUGH
    ? { kind: 'maybe', why: `${asked} has little but a form that asks for a password` } : null;
}

// headers by which a host says that it answered with a challenge
const CHALLENGE_HEADERS: Array<[string, RegExp]> = [
  ['cf-mitigated', /challenge/i], ['x-vercel-mitigated', /challenge/i], ['x-amzn-waf-action', /challenge|captcha/i],
];
// no run of `[^<>]*` passes a tag, so a body of unclosed tags costs no more
const WAIT_TITLE = /<title[^<>]*>\s*Just a moment\.\.\.\s*<\/title>/i;
// in the pages that these products answer with instead of the one asked for
const CHALLENGE_MARKS = ['captcha-delivery.com', 'px-captcha', '_Incapsula_Resource'];

/** The sign that bot protection answered in place of the page, or null. */
export function challengeOf({ status, headers, body }: Fetched): string | null {
  for (const [name, value] of CHALLENGE_HEADERS) {
    const found = headers.get(name);
    if (found !== null && value.test(found)) return `the header ${name}: ${found}`;
  }
  if (WAIT_TITLE.test(body)) return 'the title "Just a moment..."';
  const mark = status >= 400 ? CHALLENGE_MARKS.find((each) => body.includes(each)) : undefined;
  return mark === undefined ? null : `${mark} in the body`;
}
