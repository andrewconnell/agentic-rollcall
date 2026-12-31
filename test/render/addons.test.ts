import { describe, expect, it } from 'vitest';
import { applyAcceptList } from '../../src/accept.ts';
import { loadCatalog } from '../../src/catalog.ts';
import { addonLines, addonNotes, capped, findingLists, FINDINGS_CAP, NOTES_CAP } from '../../src/render/addons.ts';
import { MESSAGE_CAP } from '../../src/render/markdown.ts';
import type { AddonReport, Report } from '../../src/types.ts';
import { SOURCES } from '../stubs.ts';
import { addonReport, mixedReport, ownReport } from './report-fixture.ts';

const catalog = loadCatalog();
const titleOf = (id: string) => catalog.rules.find((rule) => rule.id === id)!.title;
const [block] = addonReport.addons!;
const withBlock = (over: Partial<AddonReport>, report: Report = addonReport): Report =>
  ({ ...report, addons: [{ ...block!, ...over }] });
const finding = (over: Partial<AddonReport['findings'][number]> = {}) =>
  ({ id: 'a', message: 'A', level: 'Error', count: 2, countField: 'crawled', rule: 'image-alt-text', ...over });
const wordsOf = (over: Partial<AddonReport>) => addonLines(withBlock(over), SOURCES)[0]!.words;
const resultOf = (report: Report, rule: string) =>
  findingLists(withBlock({ findings: [finding({ rule })] }, report), catalog)[0]!.mapped[0]!.result;

describe('addonLines', () => {
  it.each<[string, Partial<AddonReport>, string]>([
    ['unavailable', { available: false, reason: 'no key', asOf: null, findings: [] }, 'unavailable: no key'],
    ['nothing found', { findings: [] }, "no findings, as of Ahrefs' last crawl"],
    ['one finding', { findings: [finding()] }, "1 finding, as of Ahrefs' last crawl; in no count"],
    ['findings', {}, "7 findings, as of Ahrefs' last crawl; in no count"],
  ])('says it for %s, with a note and without', (_name, over, words) => {
    expect(wordsOf(over)).toBe(words);
    expect(wordsOf({ ...over, note: 'the list may be cut short' })).toBe(`${words}. Note: the list may be cut short`);
  });

  it('names the source and its page', () => {
    expect(addonLines(addonReport, SOURCES)).toMatchObject([{ title: 'Ahrefs', link: 'https://ahrefs.com/site-audit' }]);
  });
});

describe('addonNotes', () => {
  it('gives a line for each finding of the rule, with the count under the name the source gives it', () => {
    expect(addonNotes(addonReport, 'image-alt-text', SOURCES))
      .toEqual(["Ahrefs (as of Ahrefs' last crawl): Images without a text (Error, crawled: 12)"]);
    expect(addonNotes(addonReport, 'document-title', SOURCES))
      .toEqual(["Ahrefs (as of Ahrefs' last crawl): Titles are too long (crawled: 3)"]);
    expect(addonNotes(addonReport, 'robots-txt', SOURCES)).toEqual([]);
  });

  it('counts what is past its cap', () => {
    const findings = Array.from({ length: NOTES_CAP + 3 }, () => finding());
    const notes = addonNotes(withBlock({ findings }), 'image-alt-text', SOURCES);
    expect(notes).toHaveLength(NOTES_CAP + 1);
    expect(notes.at(-1)).toBe('Ahrefs: 3 more findings for this rule are in report.json');
    expect(addonNotes(withBlock({ findings: findings.slice(2) }), 'image-alt-text', SOURCES).at(-1))
      .toBe('Ahrefs: 1 more finding for this rule is in report.json');
  });
});

describe('findingLists', () => {
  it('gives each finding with the rule and what this scan says of it', () => {
    const [list] = findingLists(addonReport, catalog);
    expect(list).toMatchObject({ id: 'ahrefs', title: 'Ahrefs', asOf: "as of Ahrefs' last crawl", countField: 'crawled' });
    expect(list!.mapped.map(({ rule, message, level, count, result }) => [rule, message, level, count, result])).toEqual([
      [titleOf('image-alt-text'), 'Images without a text', 'Error', '12', 'fails'],
      [titleOf('llms-txt-structure'), 'Index file is incomplete', 'Warning', '1', 'warns'],
      [titleOf('document-title'), 'Titles are too long', '', '3', 'passes'],
      [titleOf('sitemap'), 'Sitemap is missing', 'Notice', '1', 'excluded'],
      [titleOf('ai-citations'), 'Page is not cited', 'Warning', '14', 'not checked: needs a hosted service'],
      [titleOf('api-catalog'), 'API is not described', 'Notice', '2', 'outside the profiles'],
    ]);
    expect(list!.unmapped).toEqual([
      { rule: '', message: '<img src=x> | [a](javascript:x) ##[error]', level: 'Error', count: '5', result: '' },
    ]);
  });

  it.each([
    ['https', 'not checked: needs the public site'],
    ['keyboard-access', 'not checked: needs a browser'],
    ['content-dates', 'not checked yet'],
    ['robots-txt', 'no verdict'],
  ])('says why there is no verdict on %s', (rule, words) => {
    expect(resultOf(ownReport, rule)).toBe(words);
  });

  it('says that the owner accepted the rule', () => {
    const accepted = applyAcceptList(ownReport, [{ rule: 'image-alt-text', reason: 'x', pin: null }], new Map());
    expect(resultOf(accepted, 'image-alt-text')).toBe('accepted');
  });

  // every rule has a row in a mixed run, also one that nothing judged
  it('says in a mixed run why nothing judged the rule, and the verdict where another scanner did', () => {
    expect(resultOf(mixedReport, 'sitemap')).toBe('excluded');
    expect(resultOf(mixedReport, 'ai-citations')).toBe('not checked: needs a hosted service');
    expect(resultOf(mixedReport, 'llms-txt-links-resolve')).toBe('passes');
    expect(resultOf(mixedReport, 'api-catalog')).toBe('no verdict');
  });

  it('has nothing for an add-on without findings, and for a run without add-ons', () => {
    expect(findingLists(withBlock({ findings: [] }), catalog)).toEqual([]);
    expect(findingLists(withBlock({ available: false, reason: 'x', asOf: null, findings: [] }), catalog)).toEqual([]);
    expect([addonLines(ownReport, SOURCES), addonNotes(ownReport, 'image-alt-text', SOURCES), findingLists(ownReport, catalog)])
      .toEqual([[], [], []]);
  });
});

describe('capped', () => {
  const rows = (length: number) => findingLists(
    withBlock({ findings: Array.from({ length }, () => finding()) }), catalog)[0]!.mapped;

  it('shows the first findings, and says how many there are', () => {
    expect(capped(rows(FINDINGS_CAP))).toEqual({ shown: rows(FINDINGS_CAP), rest: null });
    expect(capped(rows(FINDINGS_CAP + 1))).toEqual({
      shown: rows(FINDINGS_CAP), rest: `The first ${FINDINGS_CAP} are shown, and 1 more is in report.json.`,
    });
    expect(capped(rows(FINDINGS_CAP + 2)).rest).toBe(`The first ${FINDINGS_CAP} are shown, and 2 more are in report.json.`);
  });
});

describe('the text of an add-on', () => {
  const wild = `a\n# b\u202Ec\u200B\u0007${'x'.repeat(2 * MESSAGE_CAP)}`;

  it('is on one line, cut, and without characters that nobody sees', () => {
    const report = withBlock({
      asOf: wild, note: wild, findings: [finding({ message: wild, level: wild, countField: wild })],
    });
    const [list] = findingLists(report, catalog);
    const said = [
      ...addonLines(report, SOURCES).map(({ words }) => words),
      wordsOf({ available: false, reason: wild, asOf: null, findings: [] }),
      ...addonNotes(report, 'image-alt-text', SOURCES),
      list!.asOf, list!.countField, list!.mapped[0]!.message, list!.mapped[0]!.level,
    ];
    expect(said).toHaveLength(7);
    for (const text of said) {
      expect(text).toContain('a # bcxxx');
      expect(text).not.toMatch(/[\p{Cc}\p{Cf}]/u);
      expect(text).not.toContain('x'.repeat(MESSAGE_CAP));
    }
    // what comes after a long text is not cut off with it
    expect(said[2]).toMatch(/: 2\)$/);
  });

  it('is named when there is none', () => {
    expect(addonNotes(withBlock({ findings: [finding({ message: '\u200B' })] }), 'image-alt-text', SOURCES)[0])
      .toContain('): (no message) (Error, crawled: 2)');
  });
});
