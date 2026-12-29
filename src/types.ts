import type { AgentDocsConfig } from 'afdocs';

export type ScannerId = 'isitagentready' | 'isagentready' | 'afdocs';
export const SCANNER_IDS: readonly ScannerId[] = ['isitagentready', 'isagentready', 'afdocs'];
export type Status = 'pass' | 'warn' | 'fail' | 'skip' | 'error';
export type Verdict = 'pass' | 'warn' | 'fail' | 'skip';
export type Scope = 'site' | 'page';
export type RunScope = 'url-list' | 'site' | 'page-list';

export interface PageStatus { url: string; status: Status }
export interface CheckResult {
  scanner: ScannerId;
  checkId: string;
  status: Status;          // the scanner's own verdict; the worst of its
                           // pages only when it answers per page alone
  message: string;
  link: string | null;     // the scanner's own page for this check
  pages: PageStatus[];     // empty when the scanner gave one site-level answer
}
export type Headline =
  | { kind: 'level'; level: number; name: string }
  | { kind: 'score'; score: number; grade: string };
// a URL the scanner was to judge and gave no answer for
export interface UnansweredUrl { url: string; reason: string }
export type ScannerRun =
  | { scanner: ScannerId; available: true; scope: RunScope; headline: Headline | null;
      scopeCount?: number;     // pages the scanner says it tested, or URLs that answered
      unanswered?: UnansweredUrl[];   // left out when every URL answered
      checks: CheckResult[]; raw: unknown }
  | { scanner: ScannerId; available: false; reason: string };

export interface ScanInput {
  urls: string[];                 // validated, deduped, first is primary
  afdocsConfig: Partial<AgentDocsConfig> | null;   // read and checked, see src/inputs.ts
}
export interface Deps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
  // calls `expire` after `ms`; the result cancels it
  startTimer: (ms: number, expire: () => void) => () => void;
}
export interface Adapter {
  id: ScannerId;
  sendsUrlsTo: string | null;     // host named in the run log; null when local
  run(input: ScanInput, deps: Deps): Promise<ScannerRun>;
  // markdown, '' when nothing to add; `primary` is the first URL
  renderDetail(raw: unknown, primary: string): string;
}

export interface CatalogRule {
  id: string; title: string; description: string;
  category: string; severity: 'high' | 'medium' | 'low';
  scope: Scope; references: string[];
  checks: Partial<Record<ScannerId, string[]>>;
}
export interface Catalog { version: number; categories: string[]; rules: CatalogRule[] }

export interface Cell {
  status: Status; message: string; link: string | null;
  checkIds: string[]; pages: PageStatus[];
  testedPages: number; failingPages: number; mixed: boolean;
}
export type Flag = 'disagreement' | 'scope-difference' | null;
export interface Row {
  ruleId: string; title: string; category: string;
  severity: CatalogRule['severity'] | null; scope: Scope | null;
  verdict: Verdict; flag: Flag; references: string[];
  cells: Partial<Record<ScannerId, Cell>>;
  accepted?: { reason: string };   // the accept list takes it out of the tally
}
export interface Tally {
  pass: number; warn: number; fail: number; skip: number; applicable: number;
  accepted?: number;       // rows with `accepted`, which are in no other count
}
export interface Report {
  schemaVersion: 1;
  tool: { name: string; version: string };
  generatedAt: string;
  target: { primary: string; urls: string[] };
  scanners: Array<{ scanner: ScannerId; available: boolean; reason: string | null;
                    scope: RunScope | null; headline: Headline | null;
                    scopeCount?: number; unanswered?: UnansweredUrl[] }>;
  tally: Tally;
  rows: Row[];
  unmapped: Row[];        // ruleId is `${scanner}:${checkId}`, severity and scope null
  raw: Partial<Record<ScannerId, unknown>>;
  acceptList?: {           // present only when an accept file was given
    unused: string[];      // rule ids whose verdict was pass or skip
    unmatchedPins: Array<{
      rule: string; scanner: ScannerId; pinned: string; current: string | null;
    }>;
  };
}
