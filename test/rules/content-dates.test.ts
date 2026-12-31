import { describe, expect, it } from 'vitest';
import { judgePage, SITE } from './context.ts';
import { HOSTILE, STATIC_PAGES } from './pages.ts';

const URL_ = `${SITE}post`;
const ld = (json: string) => `<script type="application/ld+json">${json}</script>`;
const article = (more = '') => ld(`{"@context":"https://schema.org","@type":"Article"${more}}`);
const verdict = (html: string) => judgePage('content-dates', html, {}, { url: URL_ });

describe('content-dates', () => {
  it.each(STATIC_PAGES)('does not fail %s', async (_name, html) => {
    await expect(verdict(html)).resolves.not.toHaveProperty('status', 'fail');
  });

  it('judges a hostile page of 4 MB at once', async () => {
    const started = Date.now();
    await verdict(HOSTILE);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it.each([
    [article(',"datePublished":"2026-02-28T10:00:00+01:00"'), 'datePublished', '2026-02-28T10:00:00+01:00'],
    [article(',"dateModified":{"@value":"2026-02"}'), 'dateModified', '2026-02'],
    [article(',"datePublished":["2024-02-29 08:30"]'), 'datePublished', '2024-02-29 08:30'],
    [`${article()}<meta property="article:published_time" content="2026-01-01">`, 'article:published_time', '2026-01-01'],
    [`${article()}<meta name="article:modified_time" content="2026-01-02">`, 'article:modified_time', '2026-01-02'],
    [`${article()}<span itemprop="datePublished" content="2026-01-03">then</span>`, 'itemprop="datePublished"', '2026-01-03'],
    [`${article()}<time itemprop="dateModified" datetime="2026-01-04">then</time>`, 'itemprop="dateModified"', '2026-01-04'],
    [`${article()}<main><p><time datetime="2026-01-05">then</time></p></main>`, '<time datetime>', '2026-01-05'],
    [`${article()}<article><time><b>2026-01-06</b></time></article>`, '<time>', '2026-01-06'],
  ])('passes %s', async (html, place, date) => {
    await expect(verdict(html)).resolves.toEqual({ status: 'pass', message: `${place} gives the date ${date}` });
  });

  it('passes when a later date is valid', async () => {
    const html = article(',"datePublished":"soon","dateModified":"2026-03-04"');
    await expect(verdict(html)).resolves.toHaveProperty('status', 'pass');
  });

  it.each([
    [article(',"datePublished":"2026-02-30"'), 'datePublished', '2026-02-30'],
    [article(',"datePublished":"March 3"'), 'datePublished', 'March 3'],
    [article(',"datePublished":"2026-13"'), 'datePublished', '2026-13'],
    [article(',"datePublished":2026'), 'datePublished', '2026'],
    [`${article()}<main><time datetime="yesterday">x</time></main>`, '<time datetime>', 'yesterday'],
    [`${article()}<article><time>3 days ago</time></article>`, '<time>', '3 days ago'],
  ])('warns about %s', async (html, place, date) => {
    await expect(verdict(html)).resolves.toEqual({ status: 'warn', message: `no valid date: ${place} says ${date}` });
  });

  it.each(['March 3, 2026', 'Mar. 3rd, 2026', '3 March 2026', '2026-03-03', '03.03.2026', '3. März 2026',
    '3 mars 2026', '1er août 2026', '3 de marzo de 2026', '3 de março de 2026', '3 marzo 2026', '3 maart 2026',
    '03/03/2026', '3-3-2026', '2026/3/3', '2026年3月3日'])(
    'warns about a date that only the text gives: %s', async (date) => {
      await expect(verdict(`${article()}<p>Posted ${date}.</p>`)).resolves.toEqual({
        status: 'warn', message: `the page shows the date ${date} only as text`,
      });
    });

  it.each([
    article(),
    `${article()}<time datetime="2026-01-01">outside main and article</time>`,
    `${article()}<main><time hidden datetime="2026-01-01">x</time><time></time></main>`,
    `${article()}<footer>© 2026</footer>`,
    article(',"datePublished":""'),
    article(',"datePublished":{"name":"x"}'),
    `${article()}<meta charset="utf-8"><meta property="article:published_time">`,
  ])('fails an article without a date: %s', async (html) => {
    await expect(verdict(html)).resolves.toEqual({
      status: 'fail', message: 'the page is an article (its structured data has an Article) and gives no date',
    });
  });

  it.each(['3 marching 2026', '1.2/2026', 'version 10.2.1'])('reads no date in %s', async (words) => {
    await expect(verdict(`${article()}<p>${words}</p>`)).resolves.toHaveProperty('status', 'fail');
  });

  it('does not take the date of a comment', async () => {
    const comment = '<div itemprop="comment" itemscope itemtype="https://schema.org/Comment">'
      + '<b itemprop="datePublished" content="2026-01-01"></b><time datetime="2026-01-01">x</time></div>'
      + '<ol class="comment-list"><li><time itemprop="dateModified" datetime="2026-01-01">x</time></li></ol>'
      + '<article><time datetime="2026-01-01">x</time></article>';
    const html = `${article()}<article itemscope itemtype="https://schema.org/BlogPosting">${comment}</article>`;
    await expect(verdict(html)).resolves.toHaveProperty('status', 'fail');
  });

  it('warns when a broken block may hold the date', async () => {
    await expect(verdict(`${article()}${ld('{')}`)).resolves.toEqual({
      status: 'warn', message: 'no date was read; fix structured-data-valid first, as a block is broken',
    });
  });

  it('skips a page that is not clearly an article', async () => {
    await expect(verdict('<meta property="og:type" content="article"><article><h1>About</h1></article>')).resolves.toEqual({
      status: 'skip', message: 'the page is not clearly an article',
    });
  });

  it('reads nested containers and elements in linear time', async () => {
    const html = `${article()}${'<article><main>'}${'<main><div>'.repeat(20_000)}<time datetime="2026-01-01">x</time>`;
    await expect(verdict(html)).resolves.toHaveProperty('status', 'pass');
  });
});
