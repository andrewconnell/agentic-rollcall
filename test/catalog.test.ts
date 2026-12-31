import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadCatalog, parseCatalog, ruleFor } from '../src/catalog.ts';
import { MESSAGE_CAP } from '../src/render/markdown.ts';
import { CHECKS } from '../src/rules/index.ts';

function rule(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'llms-txt',
    title: 'llms.txt is published',
    description: 'The site offers an index for agents.',
    category: 'discovery',
    job: 'files',
    severity: 'medium',
    scope: 'site',
    profiles: ['base'],
    reach: 'local',
    judges: 'site',
    references: ['https://llmstxt.org/'],
    checks: { afdocs: ['llms-txt-exists'] },
    ...overrides,
  };
}

function catalog(...rules: unknown[]): Record<string, unknown> {
  return {
    version: 1,
    categories: ['discovery'],
    jobs: [{ id: 'files', title: 'Publish the files' }],
    rules,
  };
}

function messageOf(data: unknown): string {
  try {
    parseCatalog(data);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('parseCatalog did not throw');
}

describe('parseCatalog', () => {
  it('round-trips a minimal valid catalog', () => {
    const data = catalog(rule());
    expect(parseCatalog(data)).toEqual(data);
  });

  it('takes how the own check judges a rule, which is optional', () => {
    const data = catalog(rule({ judging: 'More than 10 fail.' }));
    expect(parseCatalog(data)).toEqual(data);
  });

  it.each([
    ['a missing title', { title: undefined }, 'title'],
    ['an empty description', { description: '' }, 'description'],
    ['an empty judging', { judging: '' }, 'judging'],
    ['a judging that is not a string', { judging: ['a'] }, 'judging'],
    ['an unknown scope', { scope: 'global' }, 'scope'],
    ['an unknown severity', { severity: 'urgent' }, 'severity'],
    ['an unlisted category', { category: 'other' }, 'category'],
    ['an unknown scanner', { checks: { lighthouse: ['a'] } }, "checks has unknown scanner 'lighthouse'"],
    ['checks that are not an object', { checks: [] }, 'checks'],
    ['check ids that are not a list', { checks: { afdocs: 'a' } }, 'checks.afdocs'],
    ['an empty check id', { checks: { afdocs: [''] } }, 'checks.afdocs'],
    ['no check ids at all', { checks: { afdocs: [] } }, 'checks'],
    ['a non-https reference', { references: ['http://example.com/'] }, 'references'],
    ['references that are not a list', { references: 'https://example.com/' }, 'references'],
  ])('rejects %s, naming the rule and the field', (_name, overrides, field) => {
    const message = messageOf(catalog(rule(overrides)));
    expect(message).toContain("rule 'llms-txt'");
    expect(message).toContain(field);
  });

  it.each([
    ['a missing job', { job: undefined }],
    ['an unknown job', { job: 'other' }],
  ])('rejects %s on a rule', (_name, overrides) => {
    expect(messageOf(catalog(rule(overrides)))).toContain("rule 'llms-txt': job must be one of jobs");
  });

  it.each([
    ['no jobs', undefined, 'jobs must be a list'],
    ['a job that is not an object', ['files'], 'jobs[0] must be an object'],
    ['a job without a title', [{ id: 'files' }], 'jobs[0]: title must be a non-empty string'],
    ['a malformed job id', [{ id: 'The Files', title: 'x' }], 'jobs[0]: id must be lower-case words joined by hyphens'],
  ])('rejects %s, and does not blame the rules for it', (_name, jobs, message) => {
    expect(messageOf({ ...catalog(rule()), jobs })).toBe(message);
  });

  it('rejects a job id used twice and a job that no rule names', () => {
    const files = { id: 'files', title: 'Publish the files' };
    expect(messageOf({ ...catalog(rule()), jobs: [files, files] })).toBe("job 'files': id is used by more than one job");
    expect(messageOf({ ...catalog(rule()), jobs: [files, { id: 'spare', title: 'Spare' }] })).toBe("job 'spare': no rule names it");
  });

  it('rejects a duplicate rule id', () => {
    const data = catalog(rule(), rule({ checks: { afdocs: ['other'] } }));
    expect(messageOf(data)).toBe("rule 'llms-txt': id is used by more than one rule");
  });

  it('rejects a malformed rule id, naming its position', () => {
    expect(messageOf(catalog(rule({ id: 'Bad_Id' })))).toContain('rules[0]: id');
  });

  it('rejects a check id mapped by two rules', () => {
    const data = catalog(rule(), rule({ id: 'x' }));
    expect(messageOf(data)).toBe(
      "afdocs check 'llms-txt-exists' is mapped by both 'llms-txt' and 'x'",
    );
  });

  it('allows the same check id under two scanners', () => {
    const data = catalog(rule({ checks: { afdocs: ['a'], isagentready: ['a'] } }));
    expect(() => parseCatalog(data)).not.toThrow();
  });

  it('lists every problem, one per line', () => {
    const data = catalog(rule({ scope: 'global', severity: 'urgent' }));
    expect(messageOf(data).split('\n')).toHaveLength(2);
  });

  it.each([
    ['a non-object', null, 'catalog'],
    ['a bad version', { ...catalog(), version: '1' }, 'version'],
    ['bad categories', { ...catalog(), categories: [1] }, 'categories'],
    ['rules that are not a list', { ...catalog(), rules: {} }, 'rules'],
    ['a rule that is not an object', catalog('nope'), 'rules[0]'],
  ])('rejects %s', (_name, data, expected) => {
    expect(messageOf(data)).toContain(expected);
  });
});

describe('the fields of the own scanner', () => {
  const PROFILES = "rule 'llms-txt': profiles must be base, or a list of content, docs, ecommerce, app";

  it.each([
    ['missing', undefined],
    ['not a list', 'base'],
    ['empty', []],
    ['holding an unknown name', ['content', 'shop']],
    ['holding a name twice', ['docs', 'docs']],
    ['holding base beside another name', ['base', 'docs']],
  ])('rejects profiles %s', (_name, profiles) => {
    expect(messageOf(catalog(rule({ profiles })))).toBe(PROFILES);
  });

  it('accepts several profiles', () => {
    expect(() => parseCatalog(catalog(rule({ profiles: ['content', 'docs', 'ecommerce', 'app'] })))).not.toThrow();
  });

  it.each([undefined, 'remote'])('rejects the reach %s', (reach) => {
    expect(messageOf(catalog(rule({ reach })))).toBe(
      "rule 'llms-txt': reach must be one of local, public, browser, hosted",
    );
  });

  it.each([undefined, 'host'])('rejects judges %s', (judges) => {
    expect(messageOf(catalog(rule({ judges })))).toBe("rule 'llms-txt': judges must be one of site, page");
  });

  it('accepts a rule that no other scanner checks', () => {
    expect(() => parseCatalog(catalog(rule({ checks: {} })))).not.toThrow();
  });

  it('does not let checks map the own scanner', () => {
    expect(messageOf(catalog(rule({ checks: { rollcall: ['a'] } })))).toBe(
      "rule 'llms-txt': checks has unknown scanner 'rollcall'",
    );
  });
});

describe('loadCatalog', () => {
  it('is version 2', () => {
    expect(loadCatalog().version).toBe(2);
  });

  it('puts these rules, and only these, in every profile', () => {
    const base = loadCatalog().rules.filter((entry) => entry.profiles.includes('base')).map((entry) => entry.id);
    expect(base.toSorted()).toEqual([
      'robots-txt', 'sitemap', 'llms-txt', 'llms-txt-structure', 'https', 'bot-http-access',
      'ai-crawlers-allowed', 'indexing-allowed', 'missing-pages-return-404', 'server-rendered-content',
      'document-title', 'heading-order', 'semantic-landmarks', 'page-language', 'image-alt-text',
      'link-text', 'hsts', 'content-security-policy', 'nosniff', 'frame-protection', 'referrer-policy',
    ].toSorted());
  });

  it('parses the bundled catalog', () => {
    expect(loadCatalog().rules.map((r) => r.id)).toEqual(
      expect.arrayContaining(['robots-txt', 'llms-txt', 'markdown-negotiation']),
    );
  });
});

describe('ruleFor', () => {
  const parsed = parseCatalog(catalog(rule()));

  it('returns the rule that maps a check', () => {
    expect(ruleFor(parsed, 'afdocs', 'llms-txt-exists')?.id).toBe('llms-txt');
  });

  it('returns undefined for an unknown check', () => {
    expect(ruleFor(parsed, 'afdocs', 'nope')).toBeUndefined();
    expect(ruleFor(parsed, 'isagentready', 'llms-txt-exists')).toBeUndefined();
  });
});

describe('ruleFor the own scanner', () => {
  const parsed = parseCatalog(catalog(rule({ id: 'sitemap' })));

  it('takes the check id as the rule id', () => {
    expect(ruleFor(parsed, 'rollcall', 'sitemap')?.id).toBe('sitemap');
    expect(ruleFor(parsed, 'rollcall', 'llms-txt-exists')).toBeUndefined();
  });
});

describe('the bundled catalog', () => {
  it.each(['content', 'docs', 'ecommerce', 'app'] as const)('has a check for every rule of the %s profile that can run without a browser or a service', (profile) => {
    const missing = loadCatalog().rules
      .filter((entry) => (entry.profiles.includes(profile) || entry.profiles.includes('base'))
        && ['local', 'public'].includes(entry.reach))
      .filter((entry) => !CHECKS.has(entry.id));
    expect(missing.map((entry) => entry.id)).toEqual([]);
  });

  it('has each rule without a check in the table of docs/catalog.md, with its reason', () => {
    const section = readFileSync('docs/catalog.md', 'utf8').split('## Rules without a check')[1]!.split('\n## ')[0]!;
    const listed = [...section.matchAll(/^\| `([a-z0-9-]+)` \| `reach: (\w+)` \|$/gm)].map(([, id, reach]) => `${id} ${reach}`);
    expect(listed).toEqual(loadCatalog().rules.filter(({ id }) => !CHECKS.has(id)).map(({ id, reach }) => `${id} ${reach}`));
  });

  it('has a check for every rule about payments that can run without a browser or a service', () => {
    const rules = loadCatalog().rules
      .filter((entry) => entry.job === 'payments' && ['local', 'public'].includes(entry.reach));
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.filter((entry) => !CHECKS.has(entry.id)).map((entry) => entry.id)).toEqual([]);
  });

  // the licence rule of docs/catalog.md: a phrase afdocs uses
  it('does not share a run of words with a scanner in its keyboard rule', () => {
    const found = loadCatalog().rules.find((entry) => entry.id === 'keyboard-access');
    expect(found?.description).not.toContain('in the order the');
  });

  it('has these rules, and only these, that a hosted service would judge', () => {
    const hosted = loadCatalog().rules.filter((entry) => entry.reach === 'hosted').map((entry) => entry.id);
    expect(hosted.toSorted()).toEqual([
      'ai-citations', 'ai-citations-kept', 'content-distinct', 'indexnow-submissions', 'modified-date-accurate',
    ]);
  });

  it('has no check for a rule that needs a browser or a service', () => {
    const checked = loadCatalog().rules
      .filter((entry) => ['hosted', 'browser'].includes(entry.reach) && CHECKS.has(entry.id));
    expect(checked.map((entry) => entry.id)).toEqual([]);
  });

  it('maps no scanner check to the rules about keeping content current', () => {
    const rules = loadCatalog().rules.filter((entry) => entry.job === 'content-upkeep');
    expect(rules.length).toBeGreaterThan(0);
    for (const { id, checks } of rules) expect(Object.keys(checks), id).toEqual([]);
  });

  it('names no audit vendor in a title or a description', () => {
    for (const { id, title, description } of loadCatalog().rules) {
      expect(`${title} ${description}`, id).not.toMatch(/ahrefs/i);
    }
  });

  // #52 adds the keys and removes this test
  it('maps no rule to an audit of another vendor yet', () => {
    for (const { id, checks } of loadCatalog().rules) expect(Object.keys(checks), id).not.toContain('ahrefs');
  });

  it('says how the own check judges only where there is one, and short enough to be shown whole', () => {
    for (const { id, judging, description } of loadCatalog().rules) {
      expect(description, id).not.toMatch(/Rollcall/);
      if (judging === undefined) continue;
      expect(CHECKS.has(id), id).toBe(true);
      expect(judging.length, id).toBeLessThanOrEqual(MESSAGE_CAP);
    }
  });
});
