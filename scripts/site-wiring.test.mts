import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { load as yamlLoad } from 'js-yaml';

// The project site (site/) is wired into the repo in several files, and
// each can drift without any error: a release cut by a site change, a
// quoted file that no longer runs the facts test, a key in the tree.

const REPO_ROOT = resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(REPO_ROOT, file), 'utf8');
const workflow = <T,>(name: string) => yamlLoad(read(`.github/workflows/${name}`)) as T;

test('a change under site/ cuts no release', () => {
  const config = JSON.parse(read('release-please-config.json')) as {
    packages: Record<string, { 'exclude-paths': string[] }>;
  };
  assert.ok(config.packages['.']!['exclude-paths'].includes('site'));
});

test('Dependabot updates the packages of the site', () => {
  const { updates } = yamlLoad(read('.github/dependabot.yml')) as {
    updates: Array<{ 'package-ecosystem': string; directory?: string }>;
  };
  assert.ok(updates.some((entry) => entry['package-ecosystem'] === 'npm' && entry.directory === '/site'));
});

test('test-site.yml runs when the site or a file it quotes changes', () => {
  const { on } = workflow<{ on: Record<'pull_request' | 'push', { paths: string[] }> }>('test-site.yml');
  // site/test/facts.test.ts reads every file below
  const quoted = ['site/**', 'package.json', 'README.md', 'action.yml', 'examples/**', '.github/workflows/test-site.yml'];
  assert.deepEqual([...on.pull_request.paths].sort(), [...quoted].sort());
  assert.deepEqual(on.push.paths, on.pull_request.paths);
});

test('the analytics key is not in the site content', () => {
  assert.doesNotMatch(read('site/content/site.yml'), /ahrefsKey|data-key/);
});
