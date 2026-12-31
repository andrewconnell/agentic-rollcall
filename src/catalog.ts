// The rule catalog: which check ids in each scanner mean the same thing.
// parseCatalog narrows unknown data by hand and reports every problem at
// once, so one edit to catalog/rules.json fixes them all.
import rules from '../catalog/rules.json' with { type: 'json' };
import {
  DEFAULT_SCANNERS, PROFILE_IDS, type Catalog, type CatalogRule, type ExternalScannerId, type ScannerId,
} from './types.ts';

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEVERITIES = ['high', 'medium', 'low'];
const SCOPES = ['site', 'page'];
const REACHES = ['local', 'public', 'browser', 'hosted'];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function isTextList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isText);
}

function isHttpsUrl(value: string): boolean {
  return URL.parse(value)?.protocol === 'https:';
}

// `base` alone, or a list of profiles, each named once
function isProfileList(value: unknown): boolean {
  if (!isTextList(value) || value.length === 0) return false;
  if (value.length === 1 && value[0] === 'base') return true;
  return new Set(value).size === value.length
    && value.every((name) => (PROFILE_IDS as readonly string[]).includes(name));
}

function checkProblems(checks: unknown): string[] {
  if (!isObject(checks)) return ['checks must be an object'];
  const problems: string[] = [];
  let count = 0;
  for (const [scanner, ids] of Object.entries(checks)) {
    if (!DEFAULT_SCANNERS.includes(scanner as ExternalScannerId)) {
      problems.push(`checks has unknown scanner '${scanner}'`);
    } else if (!isTextList(ids)) {
      problems.push(`checks.${scanner} must be a list of check ids`);
    } else {
      count += ids.length;
    }
  }
  // no scanner at all is a rule that only the own scanner checks
  if (problems.length === 0 && count === 0 && Object.keys(checks).length > 0) {
    problems.push('checks has no check ids');
  }
  return problems;
}

// The ids that a rule may name, or null when the list is too damaged to
// tell, so that no rule is blamed for a problem of the list.
function readJobs(jobs: unknown): { known: Set<string> | null; problems: string[] } {
  if (!Array.isArray(jobs)) return { known: null, problems: ['jobs must be a list'] };
  const problems: string[] = [];
  const known = new Set<string>();
  let readable = true;
  for (const [index, job] of (jobs as unknown[]).entries()) {
    if (!isObject(job)) {
      problems.push(`jobs[${index}] must be an object`);
      readable = false;
      continue;
    }
    const { id, title } = job;
    if (!isText(id) || !ID.test(id)) {
      problems.push(`jobs[${index}]: id must be lower-case words joined by hyphens`);
      readable = false;
    } else {
      if (known.has(id)) problems.push(`job '${id}': id is used by more than one job`);
      known.add(id);
    }
    if (!isText(title)) problems.push(`jobs[${index}]: title must be a non-empty string`);
  }
  return { known: readable ? known : null, problems };
}

function ruleProblems(
  rule: Record<string, unknown>, categories: string[], jobs: Set<string> | null,
): string[] {
  const problems: string[] = [];
  if (!isText(rule.title)) problems.push('title must be a non-empty string');
  if (!isText(rule.description)) problems.push('description must be a non-empty string');
  if (rule.judging !== undefined && !isText(rule.judging)) {
    problems.push('judging must be a non-empty string when it is given');
  }
  if (!categories.includes(rule.category as string)) {
    problems.push('category must be one of categories');
  }
  if (jobs !== null && !jobs.has(rule.job as string)) {
    problems.push('job must be one of jobs');
  }
  if (!SEVERITIES.includes(rule.severity as string)) {
    problems.push(`severity must be one of ${SEVERITIES.join(', ')}`);
  }
  if (!SCOPES.includes(rule.scope as string)) {
    problems.push(`scope must be one of ${SCOPES.join(', ')}`);
  }
  if (!isProfileList(rule.profiles)) {
    problems.push(`profiles must be base, or a list of ${PROFILE_IDS.join(', ')}`);
  }
  if (!REACHES.includes(rule.reach as string)) {
    problems.push(`reach must be one of ${REACHES.join(', ')}`);
  }
  if (!SCOPES.includes(rule.judges as string)) {
    problems.push(`judges must be one of ${SCOPES.join(', ')}`);
  }
  if (!isTextList(rule.references) || !rule.references.every(isHttpsUrl)) {
    problems.push('references must be a list of https URLs');
  }
  return [...problems, ...checkProblems(rule.checks)];
}

export function parseCatalog(data: unknown): Catalog {
  if (!isObject(data)) throw new Error('catalog must be an object');
  const problems: string[] = [];
  if (!Number.isInteger(data.version)) problems.push('version must be an integer');
  const categories = isTextList(data.categories) ? data.categories : [];
  if (!isTextList(data.categories)) problems.push('categories must be a list of names');
  const jobs = readJobs(data.jobs);
  problems.push(...jobs.problems);
  if (!Array.isArray(data.rules)) problems.push('rules must be a list');

  const ids = new Set<string>();
  const owners = new Map<string, string>(); // "scanner checkId" -> rule id
  const entries: unknown[] = Array.isArray(data.rules) ? data.rules : [];
  for (const [index, rule] of entries.entries()) {
    if (!isObject(rule)) {
      problems.push(`rules[${index}] must be an object`);
      continue;
    }
    const { id, checks } = rule;
    if (!isText(id) || !ID.test(id)) {
      problems.push(`rules[${index}]: id must be lower-case words joined by hyphens`);
      continue;
    }
    if (ids.has(id)) problems.push(`rule '${id}': id is used by more than one rule`);
    ids.add(id);
    problems.push(...ruleProblems(rule, categories, jobs.known).map((p) => `rule '${id}': ${p}`));

    for (const scanner of DEFAULT_SCANNERS) {
      const mapped = isObject(checks) ? checks[scanner] : undefined;
      for (const checkId of isTextList(mapped) ? mapped : []) {
        const key = `${scanner} ${checkId}`;
        const owner = owners.get(key);
        if (owner === undefined) {
          owners.set(key, id);
        } else {
          problems.push(`${scanner} check '${checkId}' is mapped by both '${owner}' and '${id}'`);
        }
      }
    }
  }

  // only when both lists can be read: a rule that cannot may name the job
  if (jobs.problems.length === 0 && Array.isArray(data.rules) && entries.every(isObject)) {
    const named = new Set(entries.map((rule) => rule.job));
    for (const id of jobs.known!) {
      if (!named.has(id)) problems.push(`job '${id}': no rule names it`);
    }
  }

  if (problems.length > 0) throw new Error(problems.join('\n'));
  return data as unknown as Catalog;
}

export function loadCatalog(): Catalog {
  return parseCatalog(rules);
}

export function ruleFor(
  catalog: Catalog,
  scanner: ScannerId,
  checkId: string,
): CatalogRule | undefined {
  return catalog.rules.find((rule) => (scanner === 'rollcall'
    ? rule.id === checkId
    : rule.checks[scanner]?.includes(checkId)));
}
