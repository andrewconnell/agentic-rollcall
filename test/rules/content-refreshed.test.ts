import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { judgePage, SITE } from './context.ts';
import { ld } from './ld.ts';
import { HOSTILE, STATIC_PAGES } from './pages.ts';

const URL_ = `${SITE}post`;
const NOW = Date.parse('2026-12-31T12:00:00Z');
const article = (more: Record<string, unknown> = {}, type = 'Article') => ld({ '@type': type, ...more });
const run = (html: string, url = URL_) => judgePage('content-refreshed', html, {}, { url });
const fresh = (place: string, date: string) => ({ status: 'pass', message: `${place}, the newest date, is ${date}` });
const old = (place: string, date: string, days: number) => ({
  status: 'warn', message: `${place}, the newest date, is ${date}, ${days} days ago; the article may need a review`,
});

beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('content-refreshed', () => {
  // NOW minus the end of 2025-12-30 is 365.5 days, minus the end of 2025-12-29 is 366.5 days
  it('passes a date that is 366 days old or less, and warns a day later', async () => {
    await expect(run(article({ datePublished: '2025-12-30' }))).resolves.toEqual(fresh('datePublished', '2025-12-30'));
    await expect(run(article({ datePublished: '2025-12-29' }))).resolves.toEqual(old('datePublished', '2025-12-29', 366));
  });

  it('warns about an old article and never fails it', async () => {
    await expect(run(article({ datePublished: '2012-05-01' }))).resolves.toEqual(old('datePublished', '2012-05-01', 5356));
  });

  it.each([
    [article({ datePublished: '2019-01-01', dateModified: '2026-11-01' }), 'dateModified', '2026-11-01'],
    [`${article({ datePublished: '2019-01-01' })}<meta property="article:modified_time" content="2026-11-02">`,
      'article:modified_time', '2026-11-02'],
    [`${article({ datePublished: '2019-01-01' })}<main><p>Checked on <time datetime="2026-11-03">then</time></p></main>`,
      '<time datetime>', '2026-11-03'],
    [article({ datePublished: '2026-01' }), 'datePublished', '2026-01'],
    [article({ datePublished: '2027-01-01T23:00:00-12:00' }), 'datePublished', '2027-01-01T23:00:00-12:00'],
    [article({ datePublished: '2026-11-04', dateModified: '2019-01-01' }), 'datePublished', '2026-11-04'],
  ])('takes the newest date: %s', async (html, place, date) => {
    await expect(run(html)).resolves.toEqual(fresh(place, date));
  });

  it('leaves out a date that is still to come', async () => {
    const beside = article({ datePublished: '2019-01-01', dateModified: '2027-06-01' });
    await expect(run(beside)).resolves.toHaveProperty('status', 'warn');
    await expect(run(article({ datePublished: '2027-06-01' }))).resolves.toHaveProperty('status', 'skip');
  });

  it.each(['NewsArticle', 'AnalysisNewsArticle', 'BackgroundNewsArticle', 'OpinionNewsArticle', 'ReportageNewsArticle',
    'ReviewNewsArticle', 'LiveBlogPosting', 'SatiricalArticle', 'AdvertiserContentArticle', 'ScholarlyArticle', 'Report'])(
    'does not judge %s', async (type) => {
      const skipped = { status: 'skip', message: `the article is of the type ${type}, which belongs to its date` };
      await expect(run(article({ datePublished: '2019-01-01' }, type))).resolves.toEqual(skipped);
    });

  it.each([
    '<div itemscope itemtype="https://schema.org/NewsArticle"><time itemprop="datePublished" datetime="2019-01-01">x</time></div>',
    '<div typeof="schema:Report"></div>',
  ])('does not judge news that markup declares: %s', async (markup) => {
    await expect(run(`${article({ datePublished: '2019-01-01' })}${markup}`)).resolves.toHaveProperty('status', 'skip');
  });

  it.each([
    ['no date at all', article()],
    ['a date only in the text', `${article()}<p>Updated on 3 March 2019, checked 2026-12-01.</p>`],
    ['no valid date', article({ datePublished: 'last spring' })],
    ['a placeholder year', article({ datePublished: '0001-01-01' })],
    ['a year before 1990', article({ datePublished: '1970-01-01', dateModified: '0090-01-01' })],
  ])('skips an article with %s', async (_name, html) => {
    await expect(run(html)).resolves.toEqual({
      status: 'skip', message: 'the article states no date that can be read; content-dates judges that',
    });
  });

  it.each([
    ['a list page', ld({ '@type': 'Article', datePublished: '2019-01-01' }, { '@type': 'BlogPosting', datePublished: '2019-01-02' })],
    ['a news archive', ld({ '@type': 'NewsArticle' }, { '@type': 'NewsArticle' })],
    ['a plain page with a date', '<main><h1>Terms</h1><time datetime="2019-01-01">2019</time></main>'],
  ])('does not judge %s', async (_name, html) => {
    await expect(run(html)).resolves.toEqual({ status: 'skip', message: 'the page is not clearly an article' });
  });

  // a page that its metadata marks as an article can be a static one, and can only be warned about
  it.each(STATIC_PAGES)('does not fail %s', async (_name, html) => {
    await expect(run(html)).resolves.not.toHaveProperty('status', 'fail');
  });

  it('judges a hostile page of 4 MB at once', async () => {
    const started = performance.now();
    await run(HOSTILE);
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
