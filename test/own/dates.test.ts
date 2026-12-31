import { describe, expect, it } from 'vitest';
import { parseHtml } from '../../src/own/check.ts';
import { datesOf, lastMoment } from '../../src/own/dates.ts';
import { readJsonLd } from '../../src/own/json-ld.ts';

const end = (year: number, month: number, day: number): number => Date.UTC(year, month - 1, day, 23, 59, 59, 999);

describe('lastMoment', () => {
  it.each([
    ['2026-03-05', end(2026, 3, 5)],
    ['2026-03-05T08:00:00+02:00', end(2026, 3, 5)],
    ['2026-03-05 23:59', end(2026, 3, 5)],
    ['2028-02-29', end(2028, 2, 29)],
    ['2026-03', end(2026, 3, 31)],
    ['2026-12', end(2026, 12, 31)],
  ])('reads %s as the end of that day or month', (value, moment) => {
    expect(lastMoment(value)).toBe(moment);
  });

  it.each(['2026-02-30', '2026-02-29', '2026-13', '2026-00', '2026-03-00', 'March 3', '2026', '', '2026-03-05Z'])(
    'has none for %s', (value) => {
      expect(lastMoment(value)).toBeNull();
    });
});

describe('datesOf', () => {
  it('reads the dates an article states, each with its place', () => {
    const html = '<script type="application/ld+json">{"@type":"Article","datePublished":"2026-01-02"}</script>'
      + '<meta property="article:modified_time" content="2026-02-03">'
      + '<main><time datetime="2026-03-04">then</time></main>';
    const root = parseHtml(html);
    expect(datesOf(root, readJsonLd(root, 'https://a.test/post'))).toEqual([
      { place: 'datePublished', value: '2026-01-02' },
      { place: 'article:modified_time', value: '2026-02-03' },
      { place: '<time datetime>', value: '2026-03-04' },
    ]);
  });
});
