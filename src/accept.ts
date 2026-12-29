// The accept list: rules a caller says fail on purpose, each with a
// reason. parseAcceptFile narrows the YAML by hand. Its errors name the
// entry and may name a key, a rule id or a scanner id, and quote nothing
// else of the file.
import { isObject } from './adapters/shared.ts';
import { parseYaml } from './files.ts';
import { SCANNER_IDS, type Catalog, type ScannerId } from './types.ts';

export interface AcceptEntry {
  rule: string;
  reason: string;
  pin: Partial<Record<ScannerId, string>> | null;
}

const ENTRY_KEYS = ['rule', 'reason', 'pin'];

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function checkKeys(map: Record<string, unknown>, known: string[], where: string): void {
  const unknown = Object.keys(map).find((key) => !known.includes(key));
  if (unknown !== undefined) throw new Error(`${where}: unknown key '${unknown}'`);
}

function parsePin(value: unknown, where: string): AcceptEntry['pin'] {
  if (value === undefined) return null;
  if (!isObject(value)) throw new Error(`${where}: 'pin' must be a mapping of scanner to message`);
  for (const [scanner, message] of Object.entries(value)) {
    if (!SCANNER_IDS.includes(scanner as ScannerId)) {
      throw new Error(`${where}: unknown scanner '${scanner}' under 'pin', use ${SCANNER_IDS.join(', ')}`);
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
    if (!catalog.rules.some(({ id }) => id === rule)) throw new Error(`${at}: unknown rule '${rule}'`);
    if (seen.has(rule)) throw new Error(`${at}: rule '${rule}' is listed twice`);
    seen.add(rule);
    const where = `${at} (${rule})`;
    if (!isText(reason)) throw new Error(`${where}: 'reason' must be text that is not empty`);
    return { rule, reason, pin: parsePin(pin, where) };
  });
}
