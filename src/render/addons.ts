// The add-ons in the words that the scorecard and the HTML page share. Pure
// functions, no I/O. What takes a `Writer` returns markup; a `FindingList` is
// not escaped and its texts are not cut.
import type { AddonFinding, AddonId, AddonReport, Catalog, Report, Row, Source } from '../types.ts';
import { plain, shorten } from './markdown.ts';
import { NOT_CHECKED_WORDS, titleOf } from './own.ts';
import { count, sourceOf } from './words.ts';

/** How a renderer writes a text of ours, and one of an add-on, which it also cuts. */
export interface Writer { ours: (text: string) => string; theirs: (text: string) => string }
// `words` is markup
export interface AddonLine { title: string; link: string; words: string }
// `rule` and `result` are '' for a finding that no rule maps. `result` is ours, and `said` what the scanner said to explain it.
export interface FindingRow {
  rule: string; message: string; level: string | null; count: string; result: string; said: string | null;
}
type Result = Pick<FindingRow, 'result' | 'said'>;
export interface FindingList {
  id: AddonId; title: string; asOf: string;
  countField: string;      // heads the column of `count`; an add-on has one name for all its findings
  mapped: FindingRow[]; unmapped: FindingRow[];
}

// how many findings a table shows, and how many are shown under one rule;
// report.json has them all
export const FINDINGS_CAP = 100;
export const NOTES_CAP = 10;

// a level and the name of a count are a word or two; a long one would make tall rows
const LABEL_CAP = 40;
const label = (text: string): string => shorten(plain(text), LABEL_CAP);

const VERDICT_WORDS: Record<Exclude<Row['verdict'], 'skip'>, string> = { fail: 'fails', warn: 'warns', pass: 'passes' };

/** What each add-on of the run gave, for a line beside the scanners. */
export function addonLines({ addons = [] }: Report, sources: Source[], { theirs }: Writer): AddonLine[] {
  return addons.map(({ addon, available, reason, asOf, note, findings }) => {
    const { title, link } = sourceOf(sources, addon);
    const total = findings.length;
    const words = available
      ? `${total === 0 ? 'no findings' : count(total, 'finding')}, ${theirs(asOf!)}${total === 0 ? '' : '; in no count'}`
      : `unavailable: ${theirs(reason!)}`;
    // "no findings" never stands without the reason why it may not be the whole answer
    return { title, link, words: `${words}${note === null ? '' : `. Note: ${theirs(note)}`}` };
  });
}

/** What the add-ons say about one rule, a line each. */
export function addonNotes({ addons = [] }: Report, ruleId: string, sources: Source[], { ours, theirs }: Writer): string[] {
  return addons.flatMap(({ addon, asOf, findings }) => {
    const title = ours(sourceOf(sources, addon).title);
    const own = findings.filter(({ rule }) => rule === ruleId);
    const more = own.length - NOTES_CAP;
    return [
      ...own.slice(0, NOTES_CAP).map((finding) => {
        const { message, level, countField, count: total } = finding;
        const about = `${level === null ? '' : `${theirs(label(level))}, `}${theirs(label(countField))}: ${total}`;
        return `${title} (${theirs(asOf!)}): ${theirs(message)} (${about})`;
      }),
      ...(more > 0 ? [`${title}: ${count(more, 'more finding')} for this rule ${more === 1 ? 'is' : 'are'} in report.json`] : []),
    ];
  });
}

// Why this scan has no verdict on a rule. In a mixed run a rule has a row
// even when nothing judged it.
function unjudged(row: Row | undefined, ruleId: string, { own, scanners }: Report): Result {
  const ours = (why: string): Result => ({ result: `not judged: ${why}`, said: null });
  if (own!.excluded.some(({ rule }) => rule === ruleId)) return ours('excluded');
  const why = own!.notChecked.find(({ rule }) => rule === ruleId)?.why;
  if (why !== undefined) return ours(NOT_CHECKED_WORDS[why]);
  const cell = row?.cells.rollcall ?? Object.values(row?.cells ?? {})[0];
  if (cell !== undefined) {
    return { ...ours(cell.status === 'error' ? 'could not be checked' : 'skipped'), said: plain(cell.message) };
  }
  return ours(scanners.some(({ scanner, available }) => scanner === 'rollcall' && !available)
    ? "Rollcall's own scanner was unavailable" : 'left out by the profiles');
}

// What this scan says of a rule, in words, as a dot would read as a verdict
// on the finding.
function resultOf(report: Report, ruleId: string): Result {
  const row = report.rows.find((found) => found.ruleId === ruleId);
  if (row?.accepted !== undefined) return { result: 'accepted', said: null };
  if (row !== undefined && row.verdict !== 'skip') return { result: VERDICT_WORDS[row.verdict], said: null };
  return unjudged(row, ruleId, report);
}

/** Every finding of each add-on that has any: those of a rule, and those that no rule maps. */
export function findingLists(report: Report, { rules, sources }: Pick<Catalog, 'rules' | 'sources'>): FindingList[] {
  return (report.addons ?? []).flatMap(({ addon, asOf, findings }) => {
    const [first] = findings;
    if (first === undefined) return [];
    const row = (finding: AddonReport['findings'][number]): FindingRow => {
      const { rule, message, level, count: total } = finding;
      return {
        rule: rule === null ? '' : titleOf(rules, rule),
        message,
        level: level === null ? null : label(level),
        count: String(total),
        ...(rule === null ? { result: '', said: null } : resultOf(report, rule)),
      };
    };
    return [{
      id: addon, title: sourceOf(sources, addon).title, asOf: asOf!, countField: label(first.countField),
      mapped: findings.filter(({ rule }) => rule !== null).map(row),
      unmapped: findings.filter(({ rule }) => rule === null).map(row),
    }];
  });
}

/** What stands above a list of findings. */
export function findingsIntro({ title, asOf }: FindingList, kind: 'mapped' | 'unmapped', { ours, theirs }: Writer): string {
  const from = `From ${ours(title)}, ${theirs(asOf)}`;
  return kind === 'mapped'
    ? `${from}, not of this scan. A finding changes no result and is in no count.`
    : `${from}. No rule of the catalog covers these yet, and they are in no count.`;
}

/** The findings that a table shows, and what to say of the rest. */
export function capped(rows: FindingRow[]): { shown: FindingRow[]; rest: string | null } {
  const more = rows.length - FINDINGS_CAP;
  return {
    shown: rows.slice(0, FINDINGS_CAP),
    rest: more > 0 ? `The first ${FINDINGS_CAP} are shown, and ${more} more ${more === 1 ? 'is' : 'are'} in report.json.` : null,
  };
}
