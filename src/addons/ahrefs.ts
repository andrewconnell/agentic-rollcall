// Ahrefs Site Audit: the issues of its category "AI Discoverability", from
// the latest crawl of one project. The API takes a project and no address,
// so nothing of the scanned site is sent.
import { isText } from '../accept.ts';
import { isObject } from '../adapters/shared.ts';
import { addonCheckId } from '../catalog.ts';
import { shorten } from '../render/markdown.ts';
import type { AddonFinding } from '../types.ts';
import type { Addon } from './addon.ts';
import { askJson, keyFinder, NOTES, readKey } from './request.ts';

const HOST = 'api.ahrefs.com';
const SECRET = 'AHREFS_API_KEY';
const CATEGORY_ID = addonCheckId('AI Discoverability');
const LEVELS = ['Error', 'Warning', 'Notice'];
// a field beside the list that says there is more of it
const PAGING = /next|page|paging|pagination|cursor|offset|limit|total|(?<!ac)count|more|truncated/i;
const HINTS = {
  401: `check ${SECRET}`,
  403: 'the key, its plan or the project does not allow this',
  404: 'check the project id in the config file; if it is right, the API may have changed',
  429: 'too many requests, or no API units left',
};

// A name on one line, at a length a person reads, without the characters
// that control a terminal, turn the direction of a text or are half of one.
const oneLine = (name: string): string =>
  shorten(name.replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim());

type Entry = AddonFinding | 'unreadable' | 'other category';

const levelOf = (importance: unknown): string | null => (typeof importance === 'string'
  ? LEVELS.find((level) => level.toLowerCase() === importance.toLowerCase()) ?? null : null);

// `holdsKey` is asked of each text before it is cut or compared
function readEntry(entry: unknown, holdsKey: (text: string) => boolean): Entry {
  if (!isObject(entry) || !isText(entry.category) || holdsKey(entry.category)) return 'unreadable';
  if (addonCheckId(entry.category) !== CATEGORY_ID) return 'other category';
  const { name, importance, crawled } = entry;
  const message = typeof name === 'string' && !holdsKey(name) ? oneLine(name) : '';
  if (message === '' || !Number.isSafeInteger(crawled) || (crawled as number) < 0) return 'unreadable';
  return {
    id: addonCheckId(message),
    message,
    level: levelOf(importance),
    count: crawled as number,
    countField: 'crawled',
  };
}

// What the answer may leave unsaid. It names no field, as a name is text of the answer.
function notesOf(answer: Record<string, unknown>, entries: Entry[], issues: AddonFinding[]): string[] {
  const others = Object.keys(answer).filter((name) => name !== 'issues');
  return [
    ...(entries.length === 0 ? [NOTES.noIssue] : issues.length === 0 ? [NOTES.noCategory] : []),
    ...(others.some((name) => !PAGING.test(name)) ? [NOTES.unknownFields] : []),
    ...(others.some((name) => PAGING.test(name)) ? [NOTES.cutShort] : []),
  ];
}

export const ahrefs: Addon<'ahrefs'> = {
  id: 'ahrefs',
  title: 'Ahrefs',
  secrets: [SECRET],
  hosts: [HOST],

  parseOptions(value, where) {
    if (!isObject(value)) throw new Error(`${where} must be a mapping`);
    // the member's own name could be the key
    if (Object.keys(value).some((name) => name !== 'project')) {
      throw new Error(`${where} has a member that is not known; the known ones are: project`);
    }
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
    const holdsKey = keyFinder(secret.key);
    const entries = (data.issues as unknown[]).map((entry) => readEntry(entry, holdsKey));
    const issues = entries.filter((entry) => typeof entry === 'object');
    const unreadable = entries.filter((entry) => entry === 'unreadable').length;
    // an entry that cannot be read may be of the category, so this is not "nothing found"
    if (unreadable > 0 && issues.length === 0) return unexpected('no readable issue');
    // quotes nothing of the answer
    if (unreadable > 0) deps.log(`ahrefs: ${unreadable} of ${entries.length} issues could not be read and are left out`);
    const notes = notesOf(data, entries, issues);
    return {
      available: true, asOf: "as of Ahrefs' last crawl", findings: issues.filter(({ count }) => count > 0),
      ...(notes.length > 0 && { note: notes.join('; ') }),
    };
  },
};
