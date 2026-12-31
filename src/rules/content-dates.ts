// The date of an article, in a form that a machine reads. A date that only the
// text shows is a warning: the reader has it, a program has to guess it.
import { cut, isHidden, oneLine, pageHtml, pageText, type Check } from '../own/check.ts';
import { datesOf, lastMoment } from '../own/dates.ts';
import { readJsonLd } from '../own/json-ld.ts';
import { editorial } from '../own/page-kind.ts';

// the month names and their short forms of the languages that `trust-pages` knows
const MONTHS = [
  'january|february|march|april|may|june|july|august|september|october|november|december',
  'jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec',
  'januar|jänner|februar|märz|mär|mai|juni|juli|oktober|okt|dezember|dez',
  'janvier|janv|février|févr|mars|avril|avr|juin|juillet|juil|août|septembre|octobre|novembre|décembre|déc',
  'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre',
  'janeiro|fevereiro|março|maio|junho|julho|setembro|outubro|novembro|dezembro',
  'gennaio|febbraio|aprile|maggio|giugno|luglio|settembre|ottobre|dicembre',
  'januari|februari|maart|mei|augustus',
].join('|');
const MONTH = `(?:${MONTHS})(?![\\p{L}])\\.?`;
const DAY = '\\d{1,2}(?:\\.|st|nd|rd|th|er|º)?';
// the ways a text writes a whole date: with a month's name, in digits, or as in Chinese and Japanese
const IN_TEXT = new RegExp(`(?<![\\p{L}\\p{N}])(?:${MONTH} ${DAY},? \\d{4}|${DAY} (?:de )?${MONTH},?(?: del?)? \\d{4}`
  + '|\\d{1,2}([./-])\\d{1,2}\\1\\d{4}|\\d{4}([./-])\\d{1,2}\\2\\d{1,2})(?!\\p{N})'
  + '|\\d{4}年\\d{1,2}月\\d{1,2}日', 'iu');

export const contentDates: Check = {
  rule: 'content-dates',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const data = readJsonLd(root, page.response.finalUrl);
    const article = editorial(page, data);
    if (article === null) return { status: 'skip', message: 'the page is not clearly an article' };
    const dates = datesOf(root, data);
    const valid = dates.find(({ value }) => lastMoment(value) !== null);
    if (valid !== undefined) return { status: 'pass', message: `${valid.place} gives the date ${cut(valid.value)}` };
    const [first] = dates;
    if (first !== undefined) {
      return { status: 'warn', message: `no valid date: ${first.place} says ${cut(first.value)}` };
    }
    const written = IN_TEXT.exec(oneLine(pageText(root, isHidden)));
    if (written !== null) return { status: 'warn', message: `the page shows the date ${written[0]} only as text` };
    // the broken block may hold the date
    return data.broken.length > 0
      ? { status: 'warn', message: 'no date was read; fix structured-data-valid first, as a block is broken' }
      : {
        status: article.declared ? 'fail' : 'warn',
        message: `the page is an article (${article.why}) and gives no date`,
      };
  },
};
