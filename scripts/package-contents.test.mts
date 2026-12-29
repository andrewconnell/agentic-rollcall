import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

// Guard for what the npm package ships. The tarball is whatever
// package.json's `files` and `bin` say, and nothing else checks it
// before a release: a missing font or sources in the package would
// publish cleanly.

const REPO_ROOT = resolve(import.meta.dirname, '..');

interface Package {
  name: string;
  version: string;
  private?: boolean;
  bin: Record<string, string>;
  dependencies?: Record<string, string>;
  publishConfig: { access: string; tag: string };
}

const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as Package;

const [pack] = JSON.parse(
  execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: REPO_ROOT, encoding: 'utf8' }),
) as Array<{ files: Array<{ path: string }> }>;
const paths = pack!.files.map((file) => file.path);

test('the npm package holds the CLI and nothing else', () => {
  assert.deepEqual([...paths].sort(), [
    'LICENSE',
    'README.md',
    'assets/sora-LICENSE.txt',
    'assets/sora-latin-wght-normal.woff2',
    'dist/cli.js',
    'dist/licenses.txt',
    'package.json',
  ]);
});

test('the package is public, scoped and keeps its command', () => {
  assert.equal(pkg.name, '@andrewconnell/agentic-rollcall');
  assert.equal(pkg.private, undefined);
  assert.deepEqual(pkg.bin, { 'agentic-rollcall': 'dist/cli.js' });
  // a scoped package is private on npm unless it says otherwise
  assert.deepEqual(pkg.publishConfig, { access: 'public', tag: 'latest' });
});

// the bundle holds what it imports, so an install must add nothing
test('the package asks npm to install no dependency', () => {
  assert.equal(pkg.dependencies, undefined);
});

// npm runs a bin through a link, from a folder with only the packed files
test('the packed CLI starts through a link, without node_modules', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'rollcall-pack-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of paths) {
    mkdirSync(dirname(join(dir, 'package', path)), { recursive: true });
    cpSync(join(REPO_ROOT, path), join(dir, 'package', path));
  }
  symlinkSync(join(dir, 'package', pkg.bin['agentic-rollcall']!), join(dir, 'agentic-rollcall'));
  const out = execFileSync(process.execPath, [join(dir, 'agentic-rollcall'), '--version'], { encoding: 'utf8' });
  assert.ok(out.includes(pkg.version), out);
});
