import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadCatalog } from '../src/catalog.ts';

// A rule that Rollcall's own scanner could check, but has no check for, is
// reported as "not checked yet". The list of those rules is a file, so that
// a pull request shows every change to it: a check that went missing, or a
// new rule that came without one.

const REPO_ROOT = resolve(import.meta.dirname, '..');
const LIST = 'scripts/unchecked-rules.txt';

test('unchecked-rules.txt lists every rule that could have a check and has none', () => {
  const checked = new Set(readdirSync(join(REPO_ROOT, 'src', 'rules')).map((file) => file.replace(/\.ts$/, '')));
  const unchecked = loadCatalog().rules
    .filter(({ id, reach }) => (reach === 'local' || reach === 'public') && !checked.has(id))
    .map(({ id }) => id)
    .sort();
  assert.equal(
    readFileSync(join(REPO_ROOT, LIST), 'utf8'),
    unchecked.map((id) => `${id}\n`).join(''),
    `${LIST} is out of date. Give it the ids of the rules in catalog/rules.json whose reach is local or `
      + 'public and that have no file in src/rules/: one id on each line, sorted.',
  );
});
