import type { AgentDocsConfig } from 'afdocs';
import type { Exclusion, OwnOptions } from './own/config.ts';
import type { NotCheckedReason } from './own/select.ts';

// `rollcall` is the own scanner; the rest are other projects'
export type ScannerId = 'isitagentready' | 'isagentready' | 'afdocs' | 'rollcall';
export type ExternalScannerId = Exclude<ScannerId, 'rollcall'>;
// those a run takes when none is named, and those whose checks the catalog maps
export const DEFAULT_SCANNERS: readonly ExternalScannerId[] = ['isitagentready', 'isagentready', 'afdocs'];
// every scanner a caller can name, in run order
export const SCANNER_IDS: readonly ScannerId[] = [...DEFAULT_SCANNERS, 'rollcall'];
// a source of findings beside the own scanner's, which never change a verdict
export type AddonId = 'ahrefs';
export const ADDON_IDS: readonly AddonId[] = ['ahrefs'];
export type SourceId = ScannerId | AddonId;
// a kind of site; a rule in `base` is for every kind
export type Profile = 'content' | 'docs' | 'ecommerce' | 'app';
export const PROFILE_IDS: readonly Profile[] = ['content', 'docs', 'ecommerce', 'app'];
// where the own check of a rule can run
export type Reach = 'local' | 'public' | 'browser' | 'hosted';
export type Status = 'pass' | 'warn' | 'fail' | 'skip' | 'error';
export type Verdict = 'pass' | 'warn' | 'fail' | 'skip';
export type Scope = 'site' | 'page';
export type RunScope = 'url-list' | 'site' | 'page-list';

export interface PageStatus {
  url: string; status: Status;
  reason?: string;         // why the own scanner could not check it, with `error` only
}
export interface CheckResult {
  scanner: ScannerId;
  checkId: string;
  status: Status;          // the scanner's own verdict; the worst of its
                           // pages only when it answers per page alone
  message: string;
  link: string | null;     // the scanner's own page for this check
  pages: PageStatus[];     // empty when the scanner gave one site-level answer
  messages?: string[];     // every failing or warning message, from a scanner
                           // that answers per URL; the report leaves it out
}
export type Headline =
  | { kind: 'level'; level: number; name: string }
  | { kind: 'score'; score: number; grade: string };
// a URL the scanner was to judge and gave no answer for
export interface UnansweredUrl { url: string; reason: string }
// a result the scanner had already, in place of a new scan; `at` is when it
// was made, as an ISO time, or null when the scanner does not say
export interface EarlierScan { at: string | null }
export type ScannerRun =
  | { scanner: ScannerId; available: true; scope: RunScope; headline: Headline | null;
      scopeCount?: number;     // pages the scanner says it tested, or URLs that answered
      unanswered?: UnansweredUrl[];   // left out when every URL answered
      earlierScan?: EarlierScan;      // left out when the scan is new
      checks: CheckResult[]; raw: unknown }
  | { scanner: ScannerId; available: false; reason: string };

export interface ScanInput {
  urls: string[];                 // validated, deduped, first is primary
  afdocsConfig: Partial<AgentDocsConfig> | null;   // read and checked, see src/inputs.ts
  own: OwnOptions | null;         // null unless the own scanner runs
}
export type DnsType = 'SVCB' | 'HTTPS' | 'TXT';
export type DnsRecord =
  | { type: 'SVCB' | 'HTTPS'; priority: number; target: string }   // lower case, no final dot; '' for the root name
  | { type: 'TXT'; text: string };                                 // its strings joined
export interface Deps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
  // calls `expire` after `ms`; the result cancels it
  startTimer: (ms: number, expire: () => void) => () => void;
  // milliseconds that this thread has been idle so far; time spent on work is not in it
  idle: () => number;
  // [] when the name or the type does not exist; rejects when there was no answer
  lookup: (name: string, type: DnsType) => Promise<DnsRecord[]>;
  // the IP addresses that a connection to the host would use; rejects when it has none
  resolve: (host: string) => Promise<string[]>;
}
// one kind of problem that an add-on's source reports; it changes no verdict
export interface AddonFinding {
  id: string;              // the add-on's own id, in the form of `addonCheckId`
  message: string;         // the source's own words, not escaped
  level: string | null;    // the source's own word for how bad it is
  count: number;           // at least 1
  countField: string;      // the source's own name for `count`, as only the source knows what it counts
}
// what one add-on gave to a run, in a block that no count reads
export interface AddonReport {
  addon: AddonId;
  available: boolean;
  reason: string | null;   // null when available
  asOf: string | null;     // null when unavailable
  note: string | null;     // why the findings may not be all there is to say; null for no reason
  findings: Array<AddonFinding & { rule: string | null }>;   // null when no rule maps it
}
export interface Adapter {
  id: ScannerId;
  sendsUrlsTo: string | null;     // host named in the run log; null when local
  run(input: ScanInput, deps: Deps): Promise<ScannerRun>;
  // what the scanner says beyond its checks, [] when nothing to add;
  // `primary` is the first URL
  detail(raw: unknown, primary: string): DetailBlock[];
}

// A scanner's detail as data, for each renderer to write in its own form.
// Every string is the scanner's own text, not shortened and not escaped,
// and a `url` may be anything.
export interface DetailLink { label: string; url: string }
export type DetailCell = string | DetailLink[];
export type DetailBlock =
  | { kind: 'note'; text: string }
  | { kind: 'table'; heading: string; columns: string[]; rows: DetailCell[][] }
  | { kind: 'findings'; heading: string;
      items: Array<{ severity: string; message: string; resolution: string }> };
export type Detail = Partial<Record<ScannerId, DetailBlock[]>>;

// work that the same person would do in the same place; it turns several
// rules green
export interface CatalogJob { id: string; title: string }
// who a report can name, and where a reader finds them
export interface Source { id: SourceId; title: string; link: string; kind: 'scanner' | 'addon' }
export interface CatalogRule {
  id: string; title: string;
  description: string;                 // what the rule requires of a site, whoever judges it
  judging?: string;                    // how the own check judges it, such as its thresholds
  category: string; job: string;       // the id of a CatalogJob
  severity: 'high' | 'medium' | 'low';
  scope: Scope; references: string[];
  profiles: Array<'base' | Profile>;
  reach: Reach;
  judges: Scope;                       // what the own check judges; `scope` is how the others answer
  checks: Partial<Record<SourceId, string[]>>;    // never `rollcall`, whose check ids are the rule ids
}
export interface Catalog {
  version: number; categories: string[]; jobs: CatalogJob[]; sources: Source[];   // each SourceId once
  rules: CatalogRule[];
}

export interface Cell {
  status: Status; message: string; link: string | null;
  checkIds: string[]; pages: PageStatus[];
  testedPages: number; failingPages: number; mixed: boolean;
}
export type Flag = 'disagreement' | 'scope-difference' | null;
export interface Row {
  ruleId: string; title: string; category: string;
  job?: string;            // the job's id; an unmapped row has none
  severity: CatalogRule['severity'] | null; scope: Scope | null;
  verdict: Verdict; flag: Flag; references: string[];
  cells: Partial<Record<ScannerId, Cell>>;
  // set when the accept list takes the row out of the tally; `messages` has
  // each distinct failing or warning message, where a cell has only one
  accepted?: { reason: string; messages?: Partial<Record<ScannerId, string[]>> };
}
export interface Tally {
  pass: number; warn: number; fail: number; skip: number; applicable: number;
  accepted?: number;       // rows with `accepted`, which are in no other count
}
// what the own scanner was asked to judge, and what it left out
export interface OwnReport {
  mixed: boolean;          // another scanner ran in the same run
  profiles: Profile[] | 'all';
  leftOut: number;         // rules outside the profiles
  pages: number;
  dropped?: number;        // pages past max-pages, not scanned; none without it
  unjudged?: { url: string; reason: string };   // the first page, only when none could be judged
  excluded: Exclusion[];
  notChecked: Array<{ rule: string; why: NotCheckedReason }>;
  unusedExclusions: string[];   // excluded, but outside the profiles
}
export interface Report {
  schemaVersion: 1;
  tool: { name: string; version: string };
  generatedAt: string;
  target: { primary: string; urls: string[] };
  scanners: Array<{ scanner: ScannerId; available: boolean; reason: string | null;
                    scope: RunScope | null; headline: Headline | null;
                    scopeCount?: number; unanswered?: UnansweredUrl[];
                    earlierScan?: EarlierScan }>;
  tally: Tally;
  rows: Row[];
  unmapped: Row[];        // ruleId is `${scanner}:${checkId}`, severity and scope null
  raw: Partial<Record<ScannerId, unknown>>;
  acceptList?: {           // present only when an accept file was given
    // rule ids whose verdict was pass or skip, or that an own run has no row for
    unused: string[];
    // one item per message that is not pinned; `pinned` is all that the pin
    // has for the scanner, and is empty when it does not name the scanner
    unmatchedPins: Array<{
      rule: string; scanner: ScannerId; pinned: string[]; current: string;
    }>;
  };
  own?: OwnReport;         // present only when the own scanner was named
  addons?: AddonReport[];  // present only when the config file names an add-on
}
