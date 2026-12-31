import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { load as yamlLoad } from 'js-yaml';

// action.yml is the Action's public contract: GitHub passes only the
// inputs it declares, and a caller reads only the outputs it names.

const REPO_ROOT = resolve(import.meta.dirname, '..');

interface ActionYml {
  inputs: Record<string, { required?: boolean; default?: string }>;
  outputs: Record<string, unknown>;
  runs: { using: string; main: string };
}

const action = yamlLoad(readFileSync(join(REPO_ROOT, 'action.yml'), 'utf8')) as ActionYml;
// src/main.ts is the one place that names what it reads and writes
const source = readFileSync(join(REPO_ROOT, 'src', 'main.ts'), 'utf8');
const named = (pattern: RegExp) => [...new Set([...source.matchAll(pattern)].map((m) => m[1]!))].sort();

test('action.yml declares exactly the inputs the Action reads', () => {
  assert.deepEqual(Object.keys(action.inputs).sort(), named(/input\(env, '([a-z-]+)'\)/g));
});

test('action.yml declares exactly the outputs the Action writes', () => {
  assert.deepEqual(Object.keys(action.outputs).sort(), named(/output\('([a-z-]+)'/g));
});
test('the Action runs the committed bundle on node24', () => {
  assert.equal(action.runs.using, 'node24');
  assert.equal(action.runs.main, 'dist/index.js');
  assert.ok(existsSync(join(REPO_ROOT, action.runs.main)), `${action.runs.main} is not built: run npm run build`);
});

test('action.yml declares the documented inputs and their defaults', () => {
  const defaults = Object.fromEntries(Object.entries(action.inputs).map(([name, i]) => [name, i.default]));
  assert.deepEqual(defaults, {
    urls: '',
    scanners: 'isitagentready,isagentready,afdocs',
    'fail-on': 'none',
    'output-dir': 'agentic-rollcall',
    'afdocs-config': '',
    'accept-file': '',
    config: '',
    profile: '',
  });
  const required = Object.entries(action.inputs).filter(([, i]) => i.required).map(([name]) => name);
  assert.deepEqual(required, []);
});

test('action.yml declares the documented outputs', () => {
  assert.deepEqual(Object.keys(action.outputs), [
    'report-json',
    'scorecard',
    'report-html',
    'badge',
    'failing-pages',
    'fix-prompts',
    'pass',
    'warn',
    'fail',
    'skip',
    'applicable',
    'accepted',
    'excluded',
    'not-checked',
    'isitagentready-level',
    'isagentready-score',
    'afdocs-score',
  ]);
});
