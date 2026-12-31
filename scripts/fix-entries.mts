// Turns the fix entries, catalog/fixes/<rule-id>.md, into the data that the
// bundles hold: catalog/fixes.generated.json, rule id to the parts Fix and
// Check it worked. `npm run build` writes it.
//
//   node scripts/fix-entries.mts             write the file
//   node scripts/fix-entries.mts --missing   list the rules without an entry
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadCatalog } from '../src/catalog.ts';
import { checkEntry, entryParts } from './fix-registry.mts';

const ROOT = resolve(import.meta.dirname, '..');
const FIXES = join(ROOT, 'catalog', 'fixes');
export const GENERATED = join(ROOT, 'catalog', 'fixes.generated.json');

// An entry is named by the id of its rule. The ids are what is sorted, by
// code unit: '-' sorts before '.', so the file names would put llms-txt-size
// before llms-txt
const ruleIds = (dir: string) => readdirSync(dir)
  .filter((file) => file.endsWith('.md'))
  .map((file) => file.slice(0, -'.md'.length))
  .sort();

/** The content of the generated file. Throws when an entry has a problem. */
export function renderFixes(dir: string = FIXES): string {
  const titles = new Map(loadCatalog().rules.map((rule) => [rule.id, rule.title]));
  const entries = ruleIds(dir).map((rule) => ({ rule, file: `${rule}.md`, text: readFileSync(join(dir, `${rule}.md`), 'utf8') }));
  const problems = entries.flatMap(({ file, text }) => checkEntry(file, text, titles));
  if (problems.length > 0) throw new Error(problems.join('\n'));
  const parts = Object.fromEntries(entries.map(({ rule, text }) => [rule, entryParts(text)]));
  return `${JSON.stringify(parts, null, 2)}\n`;
}

export function writeFixes(file: string = GENERATED): void {
  const text = renderFixes();
  if (!existsSync(file) || readFileSync(file, 'utf8') !== text) writeFileSync(file, text);
}

export function rulesWithoutFix(): string[] {
  const written = new Set(ruleIds(FIXES));
  return loadCatalog().rules.map((rule) => rule.id).filter((id) => !written.has(id)).sort();
}

function main(): void {
  if (process.argv.includes('--missing')) process.stdout.write(rulesWithoutFix().map((id) => `${id}\n`).join(''));
  else writeFixes();
}

if (import.meta.main) main();
