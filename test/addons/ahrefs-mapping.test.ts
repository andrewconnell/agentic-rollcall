// Which rule each issue of Ahrefs belongs to. docs/catalog.md says when two
// checks are one rule: one fix on the site has to settle both.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ahrefs } from '../../src/addons/ahrefs.ts';
import { addonCheckId, loadCatalog, ruleFor } from '../../src/catalog.ts';
import { consolidate } from '../../src/consolidate.ts';
import { AHREFS_ISSUES } from './ahrefs-names.ts';
import { KEY, stubDeps } from './stub.ts';

const catalog = loadCatalog();

const MAPPED: Record<string, string> = {
  'Article page missing Article schema': 'structured-data-page-type',
  'Article page missing machine-readable dates': 'content-dates',
  'Category page missing ItemList schema': 'listing-structured-data',
  'Changed pages not submitted to IndexNow': 'indexnow-submissions',
  'Cited content not refreshed in 12+ months': 'content-refreshed',
  'Content not refreshed in 12+ months': 'content-refreshed',
  'Date modified missing or not updated after content change': 'modified-date-accurate',
  'FAQ page missing FAQPage schema': 'faq-structured-data',
  'Inconsistent AI training bot policy': 'training-policy-consistent',
  // not ai-crawlers-allowed, which is about the whole site
  'Indexable page blocked from all AI search bots': 'pages-open-to-ai-search',
  'Indexable page blocked from some AI search bots': 'pages-open-to-ai-search',
  'Main content requires JavaScript rendering': 'server-rendered-content',
  'Organization schema missing or incomplete': 'site-identity',
  'Page lost AI citations': 'ai-citations-kept',
  'Page not cited in AI answers': 'ai-citations',
  'Page size exceeds 2 MB crawl limit': 'html-download-size',
  'Product page missing Product schema': 'structured-data-page-type',
  'Similar AI-generated content': 'content-distinct',
  'Slow server response for AI crawlers': 'ai-crawler-response-time',
};
// from a name in AHREFS_ISSUES to the reason why no rule maps it; every issue has a rule now
const UNMAPPED: Record<string, string> = {};

const ruleOf = (name: string): string | undefined => ruleFor(catalog, 'ahrefs', addonCheckId(name))?.id;

describe('the issues of Ahrefs in the catalog', () => {
  it('each have a rule, or a reason why not, and never both', () => {
    const wrong = AHREFS_ISSUES.filter((name) => (ruleOf(name) !== undefined) === Boolean(UNMAPPED[name]?.trim()));
    expect(wrong).toEqual([]);
  });

  it('each have the rule that the same fix satisfies', () => {
    expect(Object.fromEntries(AHREFS_ISSUES.filter((name) => !(name in UNMAPPED)).map((name) => [name, ruleOf(name)])))
      .toEqual(MAPPED);
  });

  it('are all that the catalog and the list of reasons name', () => {
    const known = AHREFS_ISSUES.map(addonCheckId);
    expect(catalog.rules.flatMap(({ checks }) => checks.ahrefs ?? []).filter((id) => !known.includes(id))).toEqual([]);
    expect(Object.keys(UNMAPPED).filter((name) => !AHREFS_ISSUES.includes(name))).toEqual([]);
  });

  // the licence rule of docs/catalog.md
  it('are named nowhere else in the catalog, by no run of four words', () => {
    const wordsOf = (text: string) => ` ${text.toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim()} `;
    const runs = AHREFS_ISSUES.flatMap((name) => {
      const words = wordsOf(name).trim().split(' ');
      return words.slice(3).map((_word, at) => ` ${words.slice(at, at + 4).join(' ')} `);
    });
    expect(runs.length).toBeGreaterThan(0);
    for (const { id, title, description, judging = '' } of catalog.rules) {
      for (const text of [title, description, judging].map(wordsOf)) {
        expect(runs.filter((run) => text.includes(run)), id).toEqual([]);
      }
    }
  });
});

describe('an answer of Ahrefs in a report', () => {
  const answer = JSON.parse(readFileSync('test/fixtures/ahrefs/issues.json', 'utf8')) as { issues: Array<{ name: string }> };

  async function findingsOf(data: typeof answer) {
    const { deps } = stubDeps(() => Response.json(data));
    const run = await ahrefs.run({ site: 'https://a.test/' }, { project: 1234567 }, deps, () => KEY);
    const report = consolidate({
      catalog, runs: [], urls: ['https://a.test/'], tool: { name: 'agentic-rollcall', version: '0.0.0' },
      now: new Date('2026-12-31T00:00:00Z'), addons: [{ addon: 'ahrefs', ...run }],
    });
    return report.addons![0]!.findings;
  }

  it('gives each finding the rule of the catalog', async () => {
    const findings = await findingsOf(answer);
    expect(findings).toHaveLength(AHREFS_ISSUES.length);     // one has no page, one is there twice
    for (const { message, rule } of findings) expect(rule, message).toBe(MAPPED[message]);
  });

  it('keeps an issue under a name that no rule maps', async () => {
    const renamed = 'Article page without Article schema';
    const issues = answer.issues.map((issue) => (issue.name === 'Article page missing Article schema' ? { ...issue, name: renamed } : issue));
    const findings = await findingsOf({ issues });
    expect(findings).toHaveLength(AHREFS_ISSUES.length);
    expect(findings.filter(({ rule }) => rule === null)).toMatchObject([{ message: renamed, id: addonCheckId(renamed) }]);
  });
});
