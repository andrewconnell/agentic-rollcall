import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { inlineAfdocsVersion } from './inline-afdocs-version.mts';

const AFDOCS = resolve(import.meta.dirname, '../node_modules/afdocs');

function source(file: string): string {
  return readFileSync(resolve(AFDOCS, 'dist', file), 'utf8');
}

test('inlines the version into the version module', () => {
  const output = inlineAfdocsVersion('version.js', source('version.js'), '9.8.7');

  assert.match(output, /^export const AFDOCS_VERSION = "9\.8\.7";$/m);
  assert.doesNotMatch(output, /require\('\.\.\/package\.json'\)/);
});

test('inlines the version into the HTTP client', () => {
  const output = inlineAfdocsVersion('http.js', source('http.js'), '9.8.7');

  assert.match(output, /^const pkg = \{"version":"9\.8\.7"\};$/m);
  assert.doesNotMatch(output, /readFileSync\(join/);
});

test('throws on source without the code it replaces', () => {
  for (const file of ['version.js', 'http.js'] as const) {
    assert.throws(
      () => inlineAfdocsVersion(file, "export const AFDOCS_VERSION = '1';", '9.8.7'),
      new RegExp(`afdocs/dist/${file.replace('.', '\\.')}`),
    );
  }
});
