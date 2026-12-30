// The accept list: rules a caller says fail on purpose, each with a
// reason. parseAcceptFile narrows the YAML by hand. Its errors name the
// entry and may name a key, a rule id or a scanner id, when that is short
// and plain, and quote nothing else of the file. applyAcceptList takes the
// accepted rules out of a report's tally.
import { isObject, isProblem } from './adapters/shared.ts';
import { ruleFor } from './catalog.ts';
import { tallyOf } from './consolidate.ts';
import { parseYaml } from './files.ts';
import {
  SCANNER_IDS, type Catalog, type CatalogRule, type Report, type ScannerId, type ScannerRun,
} from './types.ts';

export interface AcceptEntry {
  rule: string;
  reason: string;
  pin: Partial<Record<ScannerId, string[]>> | null;
}

/** By rule id: each distinct message of a scanner's failing or warning answers. */
export type ProblemMessages = Map<string, Partial<Record<ScannerId, string[]>>>;

const ENTRY_KEYS = ['rule', 'reason', 'pin'];

export function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

// Two messages that differ only in whitespace are the same message.
function collapsed(message: string): string {
  return message.trim().replace(/\s+/g, ' ');
}

// A key or id to put after what was wrong. Anything longer or odder than
// an id may be the contents of the wrong file, and is left out.
export function quoted(value: string): string {
  return /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? ` '${value}'` : '';
}

export function checkKeys(map: Record<string, unknown>, known: string[], where: string): void {
  const unknown = Object.keys(map).find((key) => !known.includes(key));
  if (unknown !== undefined) throw new Error(`${where}: unknown key${quoted(unknown)}`);
}

function parsePin(value: unknown, rule: CatalogRule, where: string): AcceptEntry['pin'] {
  if (value === undefined) return null;
  if (!isObject(value)) throw new Error(`${where}: 'pin' must be a mapping of scanner to message`);
  const pins = Object.entries(value);
  if (pins.length === 0) throw new Error(`${where}: 'pin' must name at least one scanner`);
  return Object.fromEntries(pins.map(([scanner, pinned]) => {
    if (!SCANNER_IDS.includes(scanner as ScannerId)) {
      throw new Error(
        `${where}: unknown scanner${quoted(scanner)} under 'pin', use ${SCANNER_IDS.join(', ')}`,
      );
    }
    // the own scanner may check any rule, and the catalog maps it to none
    if (scanner !== 'rollcall' && !rule.checks[scanner as ScannerId]?.length) {
      throw new Error(
        `${where}: no check of '${scanner}' is mapped to rule '${rule.id}', so this pin cannot match`,
      );
    }
    const messages: unknown[] = Array.isArray(pinned) ? pinned : [pinned];
    if (messages.length === 0 || !messages.every(isText)) {
      throw new Error(`${where}: the pin for '${scanner}' must be a message or a list of messages`);
    }
    if (new Set(messages.map(collapsed)).size < messages.length) {
      throw new Error(`${where}: the pin for '${scanner}' lists a message twice`);
    }
    return [scanner, messages];
  }));
}

/** Throws Error naming `path` and the entry. Never echoes file content. */
export function parseAcceptFile(path: string, content: string, catalog: Catalog): AcceptEntry[] {
  const file = `accept-file: ${path}`;
  const data = parseYaml('accept-file', path, content);
  // an empty file, or one of comments only
  if (data === null) return [];
  if (isObject(data)) checkKeys(data, ['accept'], file);
  if (!isObject(data) || !Array.isArray(data.accept)) {
    throw new Error(`${file} is not a mapping with an accept list`);
  }

  const seen = new Set<string>();
  return data.accept.map((entry: unknown, index) => {
    const at = `${file}: entry ${index + 1}`;
    if (!isObject(entry)) throw new Error(`${at} is not a mapping`);
    checkKeys(entry, ENTRY_KEYS, at);
    const { rule, reason, pin } = entry;
    if (!isText(rule)) throw new Error(`${at}: 'rule' must be a rule id`);
    const known = catalog.rules.find(({ id }) => id === rule);
    if (known === undefined) throw new Error(`${at}: unknown rule${quoted(rule)}`);
    if (seen.has(rule)) throw new Error(`${at}: rule '${rule}' is listed twice`);
    seen.add(rule);
    const where = `${at} (${rule})`;
    if (!isText(reason)) throw new Error(`${where}: 'reason' must be text that is not empty`);
    return { rule, reason, pin: parsePin(pin, known, where) };
  });
}

type UnmatchedPin = NonNullable<Report['acceptList']>['unmatchedPins'][number];

/**
 * What the scanners say is wrong, by rule. A report's cell keeps the message
 * of its worst answer only, so this reads the runs.
 */
export function problemMessages(catalog: Catalog, runs: ScannerRun[]): ProblemMessages {
  const found: ProblemMessages = new Map();
  for (const run of runs) {
    for (const check of run.available ? run.checks : []) {
      const rule = ruleFor(catalog, run.scanner, check.checkId);
      if (rule === undefined) continue;
      const byScanner = found.get(rule.id) ?? {};
      const known = byScanner[run.scanner] ?? [];
      for (const message of check.messages ?? (isProblem(check.status) ? [check.message] : [])) {
        if (known.some((other) => collapsed(other) === collapsed(message))) continue;
        known.push(message);
        found.set(rule.id, { ...byScanner, [run.scanner]: known });
      }
    }
  }
  return found;
}

// The messages about a rule that its pin does not cover.
function brokenPins(
  rule: string, pin: NonNullable<AcceptEntry['pin']>, messages: Partial<Record<ScannerId, string[]>>,
): UnmatchedPin[] {
  return SCANNER_IDS.flatMap((scanner) => {
    const pinned = pin[scanner] ?? [];
    const covered = new Set(pinned.map(collapsed));
    return (messages[scanner] ?? [])
      .filter((message) => !covered.has(collapsed(message)))
      .map((current) => ({ rule, scanner, pinned, current }));
  });
}

/** Pure. Returns a new Report; the input is not mutated. */
export function applyAcceptList(
  report: Report, entries: AcceptEntry[], messages: ProblemMessages,
): Report {
  const unused: string[] = [];
  const unmatchedPins: UnmatchedPin[] = [];
  const accepted = new Map<string, NonNullable<Report['rows'][number]['accepted']>>();
  for (const { rule, reason, pin } of entries) {
    const row = report.rows.find(({ ruleId }) => ruleId === rule);
    // an own run has no row for a rule it did not run
    if (row === undefined || row.verdict === 'pass' || row.verdict === 'skip') {
      unused.push(rule);
      continue;
    }
    // a rule that fails or warns has a message, if only an empty one
    const said = messages.get(rule)!;
    const broken = pin === null ? [] : brokenPins(rule, pin, said);
    if (broken.length === 0) accepted.set(rule, { reason, messages: said });
    else unmatchedPins.push(...broken);
  }
  const rows = report.rows.map((row) => {
    const note = accepted.get(row.ruleId);
    return note === undefined ? row : { ...row, accepted: note };
  });
  return {
    ...report,
    tally: tallyOf(rows, { countAccepted: true }),
    rows,
    acceptList: { unused, unmatchedPins },
  };
}
