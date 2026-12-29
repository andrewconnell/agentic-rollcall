import { describe, expect, it } from 'vitest';
import { loadCatalog, parseCatalog, ruleFor } from '../src/catalog.ts';

function rule(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'llms-txt',
    title: 'llms.txt is published',
    description: 'The site offers an index for agents.',
    category: 'discovery',
    job: 'files',
    severity: 'medium',
    scope: 'site',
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

  it.each([
    ['a missing title', { title: undefined }, 'title'],
    ['an empty description', { description: '' }, 'description'],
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

describe('loadCatalog', () => {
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

describe('the bundled catalog', () => {
  // the licence rule of docs/catalog.md: a phrase afdocs uses
  it('does not share a run of words with a scanner in its keyboard rule', () => {
    const found = loadCatalog().rules.find((entry) => entry.id === 'keyboard-access');
    expect(found?.description).not.toContain('in the order the');
  });
});
