// The accept list: rules a caller says fail on purpose, each with a
// reason. parseAcceptFile narrows the YAML by hand. Its errors name the
// entry and may name a key, a rule id or a scanner id, when that is short
// and plain, and quote nothing else of the file. applyAcceptList takes the
// accepted rules out of a report's tally.
import { isObject } from './adapters/shared.ts';
import { tallyOf } from './consolidate.ts';
import { parseYaml } from './files.ts';
import {
  SCANNER_IDS, type Catalog, type CatalogRule, type Report, type Row, type ScannerId,
} from './types.ts';

export interface AcceptEntry {
  rule: string;
  reason: string;
  pin: Partial<Record<ScannerId, string>> | null;
}

const ENTRY_KEYS = ['rule', 'reason', 'pin'];

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

// A key or id to put after what was wrong. Anything longer or odder than
// an id may be the contents of the wrong file, and is left out.
function quoted(value: string): string {
  return /^[A-Za-z0-9_.-]{1,64}$/.test(value) ? ` '${value}'` : '';
}

function checkKeys(map: Record<string, unknown>, known: string[], where: string): void {
  const unknown = Object.keys(map).find((key) => !known.includes(key));
  if (unknown !== undefined) throw new Error(`${where}: unknown key${quoted(unknown)}`);
}

function parsePin(value: unknown, rule: CatalogRule, where: string): AcceptEntry['pin'] {
  if (value === undefined) return null;
  if (!isObject(value)) throw new Error(`${where}: 'pin' must be a mapping of scanner to message`);
  const pins = Object.entries(value);
  if (pins.length === 0) throw new Error(`${where}: 'pin' must name at least one scanner`);
  for (const [scanner, message] of pins) {
    if (!SCANNER_IDS.includes(scanner as ScannerId)) {
      throw new Error(
        `${where}: unknown scanner${quoted(scanner)} under 'pin', use ${SCANNER_IDS.join(', ')}`,
      );
    }
    if (!rule.checks[scanner as ScannerId]?.length) {
      throw new Error(
        `${where}: no check of '${scanner}' is mapped to rule '${rule.id}', so this pin cannot match`,
      );
    }
    if (!isText(message)) throw new Error(`${where}: the pin for '${scanner}' must be a message`);
  }
  return value as AcceptEntry['pin'];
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

function collapsed(message: string): string {
  return message.trim().replace(/\s+/g, ' ');
}

// The failing and warning cells of a row that its pin does not cover.
function brokenPins(row: Row, pin: NonNullable<AcceptEntry['pin']>): UnmatchedPin[] {
  return SCANNER_IDS.flatMap((scanner) => {
    const cell = row.cells[scanner];
    if (cell?.status !== 'fail' && cell?.status !== 'warn') return [];
    const pinned = pin[scanner];
    if (pinned !== undefined && collapsed(pinned) === collapsed(cell.message)) return [];
    return [{ rule: row.ruleId, scanner, pinned: pinned ?? '', current: cell.message }];
  });
}

/** Pure. Returns a new Report; the input is not mutated. */
export function applyAcceptList(report: Report, entries: AcceptEntry[]): Report {
  const unused: string[] = [];
  const unmatchedPins: UnmatchedPin[] = [];
  const reasons = new Map<string, string>();
  for (const { rule, reason, pin } of entries) {
    const row = report.rows.find(({ ruleId }) => ruleId === rule);
    if (row === undefined) continue;
    if (row.verdict === 'pass' || row.verdict === 'skip') {
      unused.push(rule);
      continue;
    }
    const broken = pin === null ? [] : brokenPins(row, pin);
    if (broken.length === 0) reasons.set(rule, reason);
    else unmatchedPins.push(...broken);
  }
  const rows = report.rows.map((row) => {
    const reason = reasons.get(row.ruleId);
    return reason === undefined ? row : { ...row, accepted: { reason } };
  });
  return {
    ...report,
    tally: tallyOf(rows, { countAccepted: true }),
    rows,
    acceptList: { unused, unmatchedPins },
  };
}
