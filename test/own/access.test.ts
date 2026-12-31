import { describe, expect, it } from 'vitest';
import { challengeOf, gateOf, sameHostname } from '../../src/own/access.ts';
import { parseHtml } from '../../src/own/check.ts';
import type { Fetched } from '../../src/own/fetcher.ts';

const URL_A = 'https://a.test/page';
const PASSWORD = '<input type="password" name="p">';
const TEXT = `<p>${'a'.repeat(200)}</p>`;
const LITTLE = `<body><h1>Welcome</h1><form>${PASSWORD}${TEXT}</form></body>`;

function response(over: Partial<Fetched> = {}, asked = URL_A): Fetched {
  return {
    url: asked, finalUrl: asked, status: 200, headers: new Headers(), body: '', bytes: 0, truncated: false,
    redirects: [], waited: 0, ...over,
  };
}
const moved = (to: string, from = URL_A): Fetched =>
  response({ finalUrl: to, redirects: [{ from, to, status: 302 }] }, from);

const gate = (asked: string, answer: Fetched, html?: string) =>
  gateOf(asked, answer, html === undefined ? null : parseHtml(html))?.kind ?? null;
const direct = (asked: string, html?: string, status = 200) => gate(asked, response({ status }, asked), html);

describe('gateOf', () => {
  it.each([
    'https://a.test/login', 'https://a.test/LogIn/', 'https://a.test/account/sign-in.html', 'https://a.test/sign_in',
    'https://a.test/wp-login.php', 'https://a.test/forgot-password?x=1', 'https://a.test/signup',
    'https://dev.okta.com/x', 'https://okta.com/', 'https://login.microsoftonline.com/t', 'https://auth.example/',
    'https://sso.a.test/x', 'https://x.b2clogin.com/',
  ])('takes %s for a sign-in page that is meant to be one', (url) => {
    expect(direct(url, LITTLE, 401)).toBe('sign-in-page');
  });

  it.each([
    'https://a.test/blog/login-tips', 'https://notauth.example/', 'https://notokta.com/', 'https://a.test/authors',
  ])('does not take %s for one', (url) => {
    expect(direct(url)).toBeNull();
  });

  it('is gated at 401 and only maybe at 403', () => {
    expect(direct(URL_A, undefined, 401)).toBe('gated');
    expect(direct(URL_A, undefined, 403)).toBe('maybe');
  });

  it('is gated when sent to another sign-in host', () => {
    expect(gate(URL_A, moved('https://a.okta.com/app'))).toBe('gated');
    expect(gate(URL_A, moved('https://login.a.test/'), TEXT)).toBe('gated');
  });

  it('is gated when sent to a sign-in page', () => {
    expect(gate(URL_A, moved('https://a.test/login'), TEXT + PASSWORD)).toBe('gated');
    expect(gate(URL_A, moved('https://a.test/start'), `<body><form>${PASSWORD}</form>${TEXT}</body>`)).toBeNull();
  });

  it('is only maybe when sent to a page with little but a form, at no sign-in address', () => {
    expect(gate(URL_A, moved('https://a.test/start'), LITTLE)).toBe('maybe');
    const dialog = `<main>Welcome</main><div role="dialog"><form>${PASSWORD}</form></div>`;
    expect(gate('https://a.test/', moved('https://a.test/en/', 'https://a.test/'), dialog)).toBe('maybe');
  });

  it('cuts a long address in what it says', () => {
    const { why } = gateOf(URL_A, moved(`https://a.test/login?next=${'x'.repeat(5000)}`), null)!;
    expect(why.length).toBeLessThan(400);
  });

  it('is maybe when sent to a sign-in address whose form is not in the HTML', () => {
    expect(gate(URL_A, moved('https://a.test/login'), '<div id=app></div>')).toBe('maybe');
    expect(gate(URL_A, moved('https://a.test/login'))).toBe('maybe');
  });

  it('is open when sent to a page that asks for nothing', () => {
    expect(gate(URL_A, moved('https://a.test/other'), '<p>short</p>')).toBeNull();
  });

  it('is maybe for a page that is little but a password form', () => {
    expect(direct('https://a.test/anmelden', LITTLE)).toBe('maybe');
    expect(direct('https://a.test/anmelden', '<input TYPE=" Password ">')).toBe('maybe');
  });

  it('leaves a page with a sign-in form in its header open', () => {
    const header = `<body><header><form>${PASSWORD}</form></header><main>${TEXT}</main></body>`;
    expect(direct(URL_A, header)).toBeNull();
    expect(gate(URL_A, moved('https://a.test/start'), header)).toBeNull();
  });

  it('counts the text of a page that is all in one form', () => {
    const wrapped = `<form><header><input type=password></header><div><nav>menu</nav></div>${TEXT}</form>`;
    expect(direct(URL_A, `<body>${wrapped}</body>`)).toBeNull();
    expect(direct(URL_A, `<body><form><div><main>${TEXT}</main></div>${PASSWORD}</form></body>`)).toBeNull();
  });

  it.each(['header', 'footer', 'h1'])('counts the text of a page whose one form holds a %s', (part) => {
    const layout = `<form><${part}><div>${PASSWORD}</div></${part}><div>${TEXT}</div></form>`;
    expect(direct(URL_A, `<body>${layout}</body>`)).toBeNull();
    expect(gate(URL_A, moved('https://a.test/en/'), `<body>${layout}</body>`)).toBeNull();
  });

  it.each(['display:none', 'color: red; Display : None !important', 'visibility: hidden'])(
    'does not judge a sign-in dialog hidden by style="%s"', (style) => {
      const dialog = `<div style="${style}"><form>${PASSWORD}</form></div>`;
      expect(direct(URL_A, `<p>short</p>${dialog}`)).toBeNull();
      expect(gate(URL_A, moved('https://a.test/start'), `<p>short</p>${dialog}`)).toBeNull();
    });

  it('judges a field whose style hides nothing', () => {
    expect(direct(URL_A, `<div style="display:block; --display:none">${PASSWORD}</div>`)).toBe('maybe');
  });

  it.each([`<template>${PASSWORD}</template>`, `<noscript>${PASSWORD}</noscript>`, `<div hidden>${PASSWORD}</div>`])(
    'does not judge the field in %s', (html) => {
      expect(direct(URL_A, html)).toBeNull();
    });

  it.each([
    'https://a.test/page/', 'https://www.a.test/page', 'http://a.test:8080/page',
  ])('does not count a redirect to %s as one away from the page', (to) => {
    expect(gate(URL_A, moved(to), `${PASSWORD}<p>short</p>`)).toBe('maybe');
  });
});

describe('sameHostname', () => {
  it('leaves out letter case and a leading www.', () => {
    expect(sameHostname('WWW.A.test', 'a.test')).toBe(true);
    expect(sameHostname('docs.a.test', 'a.test')).toBe(false);
  });
});

describe('challengeOf', () => {
  const of = (body: string, status = 200, headers: Record<string, string> = {}) =>
    challengeOf(response({ body, status, headers: new Headers(headers) }));

  it.each([
    ['cf-mitigated', 'challenge'], ['x-vercel-mitigated', 'challenge'], ['x-amzn-waf-action', 'captcha'],
    ['x-amzn-waf-action', 'challenge'],
  ])('knows the header %s: %s', (name, value) => {
    expect(of('', 200, { [name]: value })).toBe(`the header ${name}: ${value}`);
  });

  it('knows the waiting page by its title, at any status', () => {
    expect(of('<head><title> Just a moment... </title></head>')).toBe('the title "Just a moment..."');
  });

  it.each(['captcha-delivery.com', 'px-captcha', '_Incapsula_Resource'])('knows %s in a refusal only', (mark) => {
    expect(of(`<script src="/${mark}"></script>`, 403)).toBe(`${mark} in the body`);
    expect(of(`<script src="/${mark}"></script>`, 200)).toBeNull();
  });

  it('takes a normal page for none', () => {
    const page = '<title>Just a moment with us</title><script src="/cdn-cgi/challenge-platform/x.js"></script>';
    expect(of(page, 200, { 'x-amzn-waf-action': 'count', 'cf-mitigated': 'no' })).toBeNull();
    expect(of(page, 500)).toBeNull();
  });

  it('reads a megabyte of unclosed tags quickly', () => {
    expect(of('<title'.repeat(200_000))).toBeNull();
  });
});
