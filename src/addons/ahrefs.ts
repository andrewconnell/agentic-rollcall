// Ahrefs Site Audit: the issues of its category "AI Discoverability", from
// the latest crawl of one project. The API takes a project and no address,
// so nothing of the scanned site is sent.
import { checkKeys, isText } from '../accept.ts';
import { isObject } from '../adapters/shared.ts';
import { addonCheckId } from '../catalog.ts';
import { shorten } from '../render/markdown.ts';
import type { AddonFinding } from '../types.ts';
import type { Addon } from './addon.ts';
import { askJson, readKey } from './request.ts';

const HOST = 'api.ahrefs.com';
const SECRET = 'AHREFS_API_KEY';
const CATEGORY = 'AI Discoverability';
const CATEGORY_ID = addonCheckId(CATEGORY);
const LEVELS: readonly unknown[] = ['Error', 'Warning', 'Notice'];
const HINTS = {
  401: `check ${SECRET}`,
  403: 'the key, its plan or the project does not allow this',
  404: 'check the project id in the config file',
  429: 'too many requests, or no API units left',
};

// A name on one line, at a length a person reads, without the characters
// that control a terminal or turn the direction of a text.
const oneLine = (name: string): string =>
  shorten(name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim());

type Entry = AddonFinding | 'unreadable' | 'other category';

function readEntry(entry: unknown): Entry {
  if (!isObject(entry) || !isText(entry.category)) return 'unreadable';
  if (addonCheckId(entry.category) !== CATEGORY_ID) return 'other category';
  const { name, importance, crawled } = entry;
  const message = typeof name === 'string' ? oneLine(name) : '';
  if (message === '' || !Number.isSafeInteger(crawled) || (crawled as number) < 0) return 'unreadable';
  return {
    id: addonCheckId(message),
    message,
    level: LEVELS.includes(importance) ? importance as string : null,
    urls: crawled as number,
  };
}

export const ahrefs: Addon<'ahrefs'> = {
  id: 'ahrefs',
  title: 'Ahrefs',
  secrets: [SECRET],
  hosts: [HOST],

  parseOptions(value, where) {
    if (!isObject(value)) throw new Error(`${where} must be a mapping`);
    checkKeys(value, ['project'], where);
    const { project } = value;
    if (!Number.isSafeInteger(project) || (project as number) < 1) {
      // inside the quotes that end `where`
      throw new Error(`${where.replace(/'?$/, ".project$&")} must be a positive integer`);
    }
    return { project: project as number };
  },

  async run(_target, { project }, deps, env) {
    const secret = readKey(SECRET, env);
    if ('reason' in secret) return { available: false, reason: secret.reason };
    // without a date, which means the latest crawl
    const url = `https://${HOST}/v3/site-audit/issues?project_id=${project}&output=json`;
    const answer = await askJson(url, secret.key, deps, HINTS);
    if ('reason' in answer) return { available: false, reason: answer.reason };

    const unexpected = (what: string) => ({ available: false as const, reason: `unexpected answer of ${HOST}: ${what}` });
    const { data } = answer;
    if (!isObject(data) || !Array.isArray(data.issues)) return unexpected('no list of issues');
    const entries = (data.issues as unknown[]).map(readEntry);
    const issues = entries.filter((entry) => typeof entry === 'object');
    const unreadable = entries.filter((entry) => entry === 'unreadable').length;
    // an entry that cannot be read may be of the category, so this is not "nothing found"
    if (unreadable > 0 && issues.length === 0) return unexpected('no readable issue');
    // these lines quote nothing of the answer
    if (unreadable > 0) deps.log(`ahrefs: ${unreadable} of ${entries.length} issues could not be read and are left out`);
    if (entries.length > 0 && issues.length === 0) {
      deps.log(`ahrefs: none of the ${entries.length} issues is in the category ${CATEGORY}`);
    }
    return { available: true, asOf: "as of Ahrefs' last crawl", findings: issues.filter(({ urls }) => urls > 0) };
  },
};
