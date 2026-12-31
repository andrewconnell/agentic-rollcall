// A question is a heading, a <summary>, a <dt> or a <button> whose text ends in
// a question mark. Only the outermost of them is read, so that an accordion's
// button in a heading counts once.
import type { HTMLElement } from 'node-html-parser';
import { isObject } from '../adapters/shared.ts';
import { cut, elements, isHidden, oneLine, pageHtml, tagOf, visibleText, type Check } from '../own/check.ts';
import { microdataTypes, rdfaTypes, readJsonLd, type JsonLd } from '../own/json-ld.ts';

const FAQ_PAGES = ['FAQPage', 'QAPage'];
const TITLE = /^(faqs?$|frequently asked questions)/i;
const CANDIDATE = /^(h[1-6]|summary|dt|button)$/;
const ASKS = /[?\uFF1F]$/;

const ASIDE = new Set(['nav', 'footer', 'aside']);
const apart = (element: HTMLElement): boolean => isHidden(element) || ASIDE.has(tagOf(element));

interface Shown { first: string; titled: boolean; listed: number }

// the questions that a page shows, or null when they are no FAQ
function shownFaq(root: HTMLElement): Shown | null {
  // a page's title may be in a <header>, a question of its FAQ is not
  const outside = new Set(elements(root, (element) => apart(element) || tagOf(element) === 'header'));
  const read = new Set<HTMLElement>();      // under a candidate already read
  let section: { level: number; asked: number } | null = null;
  let first = '';
  let titled = false;
  let listed = 0;
  for (const element of elements(root, apart)) {
    const tag = tagOf(element);
    if (!CANDIDATE.test(tag) || read.has(element)) continue;
    for (const under of elements(element)) read.add(under);
    const text = oneLine(visibleText(element, { skips: isHidden }));
    const level = tag.startsWith('h') ? Number(tag[1]) : null;
    if (level !== null && level <= 4 && TITLE.test(text)) {
      section = { level, asked: 0 };
    } else {
      // a heading of the FAQ's level or above ends it, also one that asks, such as a call to action
      if (level !== null && section !== null && level <= section.level) section = null;
      if (ASKS.test(text) && outside.has(element)) {
        first ||= text;
        if (tag === 'summary' || tag === 'dt') listed += 1;
        if (section !== null) {
          section.asked += 1;
          titled ||= section.asked >= 2;
        }
      }
    }
  }
  return titled || listed >= 3 ? { first, titled, listed } : null;
}

// whether the page has FAQ markup, and whether that holds a question
function markup(root: HTMLElement, data: JsonLd): 'question' | 'empty' | 'none' {
  const isQuestionType = (type: unknown): boolean => typeof type === 'string' && type.endsWith('Question');
  // once, as a page can point to one node of many types many times
  const questions = new Set<unknown>(data.entities
    .filter(({ id, types }) => id !== null && types.some(isQuestionType)).map(({ id }) => id));
  const isQuestion = (node: unknown): boolean => isObject(node)
    && (questions.has(node['@id']) || [node['@type']].flat().some(isQuestionType));
  const pages = data.entities.filter(({ types }) => types.some((type) => FAQ_PAGES.includes(type)));
  const written = new Set([...microdataTypes(root), ...rdfaTypes(root)]);
  const marked = FAQ_PAGES.some((type) => written.has(type));
  if (pages.some(({ properties }) => [properties['mainEntity']].flat().some(isQuestion))
    || marked && written.has('Question')) return 'question';
  return pages.length > 0 || marked ? 'empty' : 'none';
}

export const faqStructuredData: Check = {
  rule: 'faq-structured-data',
  judges: 'page',
  async run(page) {
    const root = pageHtml(page);
    const data = readJsonLd(root, page.response.finalUrl);
    const found = markup(root, data);
    if (found === 'question') return { status: 'pass', message: 'the FAQ markup holds a question' };
    if (found === 'empty') return { status: 'warn', message: 'the FAQ markup has no Question' };
    const shown = shownFaq(root);
    if (shown === null) return { status: 'skip', message: 'no visible FAQ and no FAQ markup' };
    if (!shown.titled) {
      return {
        status: 'warn', message: `the page lists ${shown.listed} questions (first: ${cut(shown.first)}) without FAQ markup`,
      };
    }
    const is = `the page shows an FAQ (first question: ${cut(shown.first)})`;
    // the broken block may hold the markup
    return data.broken.length > 0
      ? { status: 'warn', message: `${is} and no FAQ markup was read; fix structured-data-valid first, as a block is broken` }
      : { status: 'fail', message: `${is} and has no FAQPage or QAPage markup` };
  },
};
