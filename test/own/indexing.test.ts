import { describe, expect, it } from 'vitest';
import { parseHtml, type Page } from '../../src/own/check.ts';
import { notIndexable, robotsDirectives } from '../../src/own/indexing.ts';

const URL_ = 'https://a.test/post';
const page = (html: string, header?: string, finalUrl = URL_): Page => ({
  url: finalUrl,
  html: parseHtml(html),
  response: { finalUrl, headers: new Headers(header === undefined ? {} : { 'x-robots-tag': header }) },
} as unknown as Page);

const meta = (content: string, name = 'robots'): string => `<meta name="${name}" content="${content}">`;
const canonical = (href: string, rel = 'canonical'): string => `<link rel="${rel}" href="${href}">`;

describe('robotsDirectives', () => {
  it('gives each robots meta in order, then the header, with the names in lower case', () => {
    const html = `${meta('NoFollow , NOINDEX', 'ROBOTS')}<meta name="description" content="noindex">${meta('none', 'bingbot')}`;
    expect(robotsDirectives(page(html, 'googlebot: noindex, max-snippet: 0'))).toEqual([
      { place: '<meta name="robots">', value: 'NoFollow , NOINDEX', names: ['nofollow', 'noindex'] },
      { place: '<meta name="bingbot">', value: 'none', names: ['none'] },
      { place: 'X-Robots-Tag', value: 'googlebot: noindex, max-snippet: 0', names: ['noindex', 'max-snippet: 0'] },
    ]);
  });

  it('keeps the colon of a directive that has one', () => {
    expect(robotsDirectives(page('', 'unavailable_after: 25 Jun 2030'))[0]!.names).toEqual(['unavailable_after: 25 jun 2030']);
  });

  it('reads a meta without content, and leaves out what a template holds', () => {
    expect(robotsDirectives(page(`<meta name="robots"><template>${meta('noindex')}</template>`)))
      .toEqual([{ place: '<meta name="robots">', value: '', names: [''] }]);
  });
});

describe('notIndexable', () => {
  it.each([
    ['a meta noindex', meta('noindex'), undefined, '<meta name="robots"> says noindex'],
    ['a meta none', meta('none, nofollow'), undefined, '<meta name="robots"> says none, nofollow'],
    ['a header noindex', '', 'noindex', 'X-Robots-Tag says noindex'],
    ['a header for one crawler', '', 'googlebot: noindex', 'X-Robots-Tag says googlebot: noindex'],
  ])('gives a reason for %s', (_name, html, header, why) => {
    expect(notIndexable(page(html, header))).toBe(why);
  });

  it.each([
    ['nothing', ''],
    ['nosnippet alone', meta('nosnippet')],
    ['a relative canonical address of itself', canonical('/post')],
    ['itself with a fragment', canonical('https://a.test/post#top')],
    ['itself with a closing slash', canonical('https://a.test/post/')],
    ['itself with another scheme', canonical('http://a.test/post')],
    ['itself with www.', canonical('https://www.a.test/post')],
    ['itself with all of these', canonical('http://www.A.test/post/#top')],
    ['a canonical address that does not parse', canonical('http://[')],
    ['an empty canonical link', canonical('  ')],
    ['a canonical link without href', '<link rel="canonical">'],
    ['a first canonical link of itself', `${canonical('/post')}${canonical('/other')}`],
    ['a link with another rel', canonical('/other', 'alternate')],
  ])('is null for %s', (_name, html) => {
    expect(notIndexable(page(html))).toBeNull();
  });

  it.each([
    ['another page', canonical('/other'), 'https://a.test/other'],
    ['rel words in any case', canonical('/other', 'Canonical nofollow'), 'https://a.test/other'],
    ['the first of two', `${canonical('/first')}${canonical('/post')}`, 'https://a.test/first'],
    ['the first that has an address', `${canonical(' ')}${canonical('/b')}`, 'https://a.test/b'],
  ])('names the canonical address for %s', (_name, html, address) => {
    expect(notIndexable(page(html))).toBe(`it names ${address} as its canonical address`);
  });

  it('takes an address without www., a closing slash or upper-case escapes for the same page', () => {
    const from = 'https://www.a.test/caf%C3%A9/?q=%2F';
    expect(notIndexable(page(canonical('http://a.test/caf%c3%a9?q=%2f'), undefined, from))).toBeNull();
    expect(notIndexable(page(canonical('https://www.a.test'), undefined, 'http://a.test/'))).toBeNull();
  });

  it.each([
    ['another host', 'https://b.test/post'],
    ['another subdomain', 'https://docs.a.test/post'],
    ['another port', 'https://a.test:8443/post'],
    ['another query', 'https://a.test/post?page=2'],
    ['a path in another case', 'https://a.test/Post'],
  ])('takes %s for another page', (_name, address) => {
    expect(notIndexable(page(canonical(address)))).toBe(`it names ${address} as its canonical address`);
  });

  it('resolves against the address after redirects, and cuts a long one', () => {
    expect(notIndexable(page(canonical('b'), undefined, 'https://a.test/dir/a')))
      .toBe('it names https://a.test/dir/b as its canonical address');
    const long = notIndexable(page(canonical(`/${'x'.repeat(500)}`)))!;
    expect(long).toContain('...');
    expect(long.length).toBeLessThan(300);
  });
});
