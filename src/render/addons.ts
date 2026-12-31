// The add-ons in the words that the scorecard and the HTML page share. Pure
// functions, no I/O. Every text of an add-on is cut and on one line here, and
// none of it is escaped: markdown needs `inert`, HTML `escapeHtml`.
import type { AddonFinding, AddonId, AddonReport, Catalog, Report, Row, Source } from '../types.ts';
import { plain } from './markdown.ts';
import { NOT_CHECKED_WORDS, titleOf } from './own.ts';
import { count, sourceOf } from './words.ts';

export interface AddonLine { title: string; link: string; words: string }
// `rule` and `result` are '' for a finding that no rule maps
export interface FindingRow { rule: string; message: string; level: string; count: string; result: string }
export interface FindingList {
  id: AddonId; title: string; asOf: string;
  countField: string;      // heads the column of `count`; an add-on has one name for all its findings
  mapped: FindingRow[]; unmapped: FindingRow[];
}

// how many findings a table shows, and how many are shown under one rule;
// report.json has them all
export const FINDINGS_CAP = 100;
export const NOTES_CAP = 10;

const VERDICT_WORDS: Record<Exclude<Row['verdict'], 'skip'>, string> = { fail: 'fails', warn: 'warns', pass: 'passes' };

/** What each add-on of the run gave, for a line beside the scanners. */
export function addonLines({ addons = [] }: Report, sources: Source[]): AddonLine[] {
  return addons.map(({ addon, available, reason, asOf, note, findings }) => {
    const { title, link } = sourceOf(sources, addon);
    const total = findings.length;
    const words = available
      ? `${total === 0 ? 'no findings' : count(total, 'finding')}, ${plain(asOf!)}${total === 0 ? '' : '; in no count'}`
      : `unavailable: ${plain(reason!)}`;
    // "no findings" never stands without the reason why it may not be the whole answer
    return { title, link, words: `${words}${note === null ? '' : `. Note: ${plain(note)}`}` };
  });
}

function messageOf({ message }: AddonFinding): string {
  return plain(message) || '(no message)';
}

/** What the add-ons say about one rule, a line each. */
export function addonNotes({ addons = [] }: Report, ruleId: string, sources: Source[]): string[] {
  return addons.flatMap(({ addon, asOf, findings }) => {
    const { title } = sourceOf(sources, addon);
    const own = findings.filter(({ rule }) => rule === ruleId);
    const more = own.length - NOTES_CAP;
    return [
      ...own.slice(0, NOTES_CAP).map((finding) => {
        const { level, countField, count: total } = finding;
        const about = `${level === null ? '' : `${plain(level)}, `}${plain(countField)}: ${total}`;
        return `${title} (${plain(asOf!)}): ${messageOf(finding)} (${about})`;
      }),
      ...(more > 0 ? [`${title}: ${count(more, 'more finding')} for this rule ${more === 1 ? 'is' : 'are'} in report.json`] : []),
    ];
  });
}

// What this scan says of a rule, in words, as a dot would read as a verdict
// on the finding. In a mixed run a rule has a row even when nothing judged it.
function resultWords({ rows, own }: Report, ruleId: string): string {
  const row = rows.find((found) => found.ruleId === ruleId);
  if (row?.accepted !== undefined) return 'accepted';
  if (row !== undefined && row.verdict !== 'skip') return VERDICT_WORDS[row.verdict];
  if (own!.excluded.some(({ rule }) => rule === ruleId)) return 'excluded';
  const why = own!.notChecked.find(({ rule }) => rule === ruleId)?.why;
  if (why !== undefined) return why === 'no-check' ? NOT_CHECKED_WORDS[why] : `not checked: ${NOT_CHECKED_WORDS[why]}`;
  return row === undefined ? 'outside the profiles' : 'no verdict';
}

/** Every finding of each add-on that has any: those of a rule, and those that no rule maps. */
export function findingLists(report: Report, { rules, sources }: Pick<Catalog, 'rules' | 'sources'>): FindingList[] {
  return (report.addons ?? []).flatMap(({ addon, asOf, findings }) => {
    const [first] = findings;
    if (first === undefined) return [];
    const row = (finding: AddonReport['findings'][number]): FindingRow => {
      const { rule, level, count: total } = finding;
      return {
        rule: rule === null ? '' : titleOf(rules, rule),
        message: messageOf(finding),
        level: plain(level ?? ''),
        count: String(total),
        result: rule === null ? '' : resultWords(report, rule),
      };
    };
    return [{
      id: addon, title: sourceOf(sources, addon).title, asOf: plain(asOf!), countField: plain(first.countField),
      mapped: findings.filter(({ rule }) => rule !== null).map(row),
      unmapped: findings.filter(({ rule }) => rule === null).map(row),
    }];
  });
}

/** What stands above a list of findings. */
export function findingsIntro({ title, asOf }: FindingList, kind: 'mapped' | 'unmapped'): string {
  return kind === 'mapped'
    ? `From ${title}, ${asOf}, not of this scan. A finding changes no result and is in no count.`
    : `From ${title}, ${asOf}. No rule of the catalog covers these yet, and they are in no count.`;
}

/** The findings that a table shows, and what to say of the rest. */
export function capped(rows: FindingRow[]): { shown: FindingRow[]; rest: string | null } {
  const more = rows.length - FINDINGS_CAP;
  return {
    shown: rows.slice(0, FINDINGS_CAP),
    rest: more > 0 ? `The first ${FINDINGS_CAP} are shown, and ${more} more ${more === 1 ? 'is' : 'are'} in report.json.` : null,
  };
}
