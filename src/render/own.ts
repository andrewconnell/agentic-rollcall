// The own scanner in the words that the scorecard and the HTML page share.
// Pure functions, no I/O. None of it is escaped.
import type { NotCheckedReason } from '../own/select.ts';
import { DEFAULT_SCANNERS, SCANNER_IDS } from '../types.ts';
import type { Catalog, Cell, OwnReport, Report, Row, ScannerId } from '../types.ts';
import { count, SCANNERS } from './words.ts';

type Rules = Catalog['rules'];

// also for the run log
export const MIXED_NOTE = "This run mixes Rollcall's own scanner with other scanners. "
  + 'The own scanner is meant to be run in their place, not beside them.';
export const OWN_NAME = "Rollcall's own checks";
export const JUDGING = 'How Rollcall judges it';
export const OWN_PLACE = 'local, no URL is sent to a scanning service';

// in a run with other scanners, which did judge the rule or the page
const BY_OWN = " by Rollcall's own scanner";

const NOT_CHECKED_WORDS: Record<NotCheckedReason, string> = {
  public: 'needs the public site',
  browser: 'needs a browser',
  hosted: 'needs a hosted service',
  'no-check': 'not checked yet',
};
const NOT_CHECKED_REASONS = Object.keys(NOT_CHECKED_WORDS) as NotCheckedReason[];

// The columns of a table of rules: in a run of the own scanner alone, its
// verdict is the only one.
export function columnsOf({ own }: Report): readonly ScannerId[] {
  if (own === undefined) return DEFAULT_SCANNERS;
  return own.mixed ? SCANNER_IDS : ['rollcall'];
}

// whether the own scanner ran alone
export function ownMode({ own }: Report): boolean {
  return own !== undefined && !own.mixed;
}

// a rule that the run may have no row for
export function titleOf(rules: Rules, id: string): string {
  return rules.find((rule) => rule.id === id)!.title;
}

function profileWords({ profiles, leftOut, mixed }: OwnReport): string {
  const names = `Profiles: ${profiles === 'all' ? 'all' : profiles.join(', ')}`;
  if (leftOut === 0) return names;
  const [are, were] = leftOut === 1 ? ['is', 'was'] : ['are', 'were'];
  return `${names}. ${count(leftOut, 'rule')} ${are} outside these profiles and ${were} not run${mixed ? BY_OWN : ''}.`;
}

/** The pages of the run past its limit, or null when there were none. Also for the run log. */
export function droppedWords({ pages, dropped = 0 }: Pick<OwnReport, 'pages' | 'dropped'>): string | null {
  if (dropped === 0) return null;
  const [are, were] = dropped === 1 ? ['is', 'was'] : ['are', 'were'];
  // a run that left pages out took as many as it may
  return `${count(dropped, 'page')} ${are} past max-pages (${pages}) and ${were} not scanned`;
}

/** The pages of the sitemap that were not asked, or null when there were none. It quotes the site. Also for the run log. */
export function heldWords({ held }: Pick<OwnReport, 'held'>, by = ''): string | null {
  if (held === undefined) return null;
  const { count: pages, url, why } = held;
  return `${count(pages, 'page')} of the sitemap ${pages === 1 ? 'was' : 'were'} not asked${by}, such as ${url}: ${why}`;
}

/** Why the pages of the run got no verdict, or null when one did. It quotes the site. Also for the run log. */
export function unjudgedWords({ unjudged }: Pick<OwnReport, 'unjudged'>, by = ''): string | null {
  return unjudged === undefined ? null : `No page was judged${by}. ${unjudged.url}: ${unjudged.reason}`;
}

// what a report says under its heading on how much the own scanner judged
export function extentWords(own: OwnReport): string[] {
  const dropped = droppedWords(own);
  const held = heldWords(own, own.mixed ? BY_OWN : '');
  const unjudged = unjudgedWords(own, own.mixed ? BY_OWN : '');
  return [
    profileWords(own),
    ...(dropped === null ? [] : [`${dropped}${own.mixed ? BY_OWN : ''}.`]),
    ...(held === null ? [] : [`${held}.`]),
    ...(unjudged === null ? [] : [unjudged]),
  ];
}

export function excludedRules({ excluded }: OwnReport, rules: Rules): Array<{ title: string; reason: string }> {
  return excluded.map(({ rule, reason }) => ({ title: titleOf(rules, rule), reason }));
}

export function unusedExclusionNotes({ unusedExclusions }: OwnReport): string[] {
  return unusedExclusions.map((rule) => `'${rule}' is excluded, but the profiles already leave it out`);
}

// the titles of the rules without a check in this run, by reason
export function notCheckedRules({ notChecked }: OwnReport, rules: Rules): Array<{ why: string; titles: string[] }> {
  return NOT_CHECKED_REASONS.flatMap((reason) => {
    const titles = notChecked.filter(({ why }) => why === reason).map(({ rule }) => titleOf(rules, rule));
    return titles.length === 0 ? [] : [{ why: NOT_CHECKED_WORDS[reason], titles }];
  });
}

// How the own check judges a rule, for a row that the own scanner answered; null
// for any other, as another scanner judges by rules of its own.
export function judgingOf({ ruleId, cells }: Row, rules: Rules): string | null {
  if (cells.rollcall === undefined) return null;
  return rules.find(({ id }) => id === ruleId)?.judging ?? null;
}

// In a run of the own scanner alone, which checks of the others match the
// rule, or null when none does.
export function seeAlso(report: Report, { ruleId }: Row, rules: Rules): string | null {
  if (!ownMode(report)) return null;
  const { checks } = rules.find(({ id }) => id === ruleId)!;
  const named = DEFAULT_SCANNERS.flatMap((id) => {
    const ids = checks[id] ?? [];
    return ids.length === 0 ? [] : [`${SCANNERS[id].name} (${ids.join(', ')})`];
  });
  return named.length === 0 ? null : `See also: ${named.join(', ')}`;
}

// An error on one page is below the pass of another, so a cell of the own
// scanner says it beside its dot; '' when every page was checked.
export function uncheckedWords({ pages }: Cell, id: ScannerId): string {
  const unchecked = id === 'rollcall' ? pages.filter(({ status }) => status === 'error').length : 0;
  return unchecked === 0 ? '' : `${count(unchecked, 'page')} could not be checked`;
}

// The checks of the whole site that the own scanner could not run, and why.
// A page check says it for each page instead.
export function failedChecks({ rows }: Report): Array<{ title: string; message: string }> {
  return rows.flatMap(({ title, cells: { rollcall: found } }) => (
    found?.status === 'error' && found.pages.length === 0 ? [{ title, message: found.message }] : []));
}
