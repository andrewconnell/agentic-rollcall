// Whether an article was published or revised lately, by the dates that it
// states for a machine. Some texts stay true, so age alone only warns.
import type { HTMLElement } from 'node-html-parser';
import { cut, pageHtml, wordsOf, type Check } from '../own/check.ts';
import { datesOf, lastMoment } from '../own/dates.ts';
import { microdataTypes, rdfaTypes, readJsonLd } from '../own/json-ld.ts';
import { editorial, isBeside } from '../own/page-kind.ts';

// what belongs to its date: news, what happened live or was meant for then, and what others cite by its year
const DATED = new Set([
  'NewsArticle', 'AnalysisNewsArticle', 'BackgroundNewsArticle', 'OpinionNewsArticle', 'ReportageNewsArticle',
  'ReviewNewsArticle', 'LiveBlogPosting', 'SatiricalArticle', 'AdvertiserContentArticle', 'ScholarlyArticle', 'Report',
]);
const DAY = 86_400_000;
const MOST_DAYS = 366;
const AHEAD = 2 * DAY;           // every time zone, and the end of the day that a date stands for
const FIRST_YEAR = 1990;         // an earlier one is a placeholder, such as 0001 or 1970

// a list of other articles, whose dates are not this one's
const isOther = (element: HTMLElement): boolean => isBeside(element)
  || wordsOf(element, 'class').some((word) => /^related(?:$|[-_])/.test(word));

export const contentRefreshed: Check = {
  rule: 'content-refreshed',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const data = readJsonLd(root, page.response.finalUrl);
    if (editorial(page, data) === null) return { status: 'skip', message: 'the page is not clearly an article' };
    const type = [...data.entities.flatMap(({ types }) => types), ...microdataTypes(root), ...rdfaTypes(root)]
      .find((each) => DATED.has(each));
    if (type !== undefined) {
      return { status: 'skip', message: `the article is of the type ${type}, which belongs to its date` };
    }
    const now = Date.now();
    let newest: { place: string; value: string; at: number } | undefined;
    for (const { place, value } of datesOf(root, data, isOther)) {
      const at = lastMoment(value);
      if (at === null || at > now + AHEAD || Number(value.slice(0, 4)) < FIRST_YEAR) continue;
      if (newest === undefined || at > newest.at) newest = { place, value, at };
    }
    if (newest === undefined) {
      return { status: 'skip', message: 'the article states no date that can be read; content-dates judges that' };
    }
    const is = `${newest.place}, the newest date, is ${cut(newest.value)}`;
    const age = now - newest.at;
    return age <= MOST_DAYS * DAY
      ? { status: 'pass', message: is }
      : { status: 'warn', message: `${is}, ${Math.floor(age / DAY)} days ago; the article may need a review` };
  },
};
