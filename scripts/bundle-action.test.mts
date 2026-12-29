// The committed bundles must not look for afdocs' package.json: in a
// bundle that path is ours. This shows the plugin in bundle-action.mts
// ran on the real entry points.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

const ROOT = resolve(import.meta.dirname, '..');
const { version } = JSON.parse(
  readFileSync(resolve(ROOT, 'node_modules/afdocs/package.json'), 'utf8'),
) as { version: string };

// the two ways afdocs reads it (scripts/inline-afdocs-version.mts), as
// esbuild would print them
const READS = [
  /\(\s*["']\.\.\/package\.json["']\s*\)/,
  /["']\.\.["'],\s*["']package\.json["']/,
];

for (const bundle of ['dist/index.js', 'dist/cli.js']) {
  test(`${bundle} holds afdocs with its version inlined`, () => {
    const code = readFileSync(resolve(ROOT, bundle), 'utf8');

    for (const read of READS) assert.doesNotMatch(code, read);
    assert.ok(code.includes(`AFDOCS_VERSION = ${JSON.stringify(version)}`), 'afdocs is not inlined');
  });
}
