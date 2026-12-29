import assert from 'node:assert/strict';
import type { Metafile } from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { packageFolders, renderNotices } from './third-party-notices.mts';

const ROOT = resolve(import.meta.dirname, '..');
const RULE = '-'.repeat(72);

function metafile(inputs: Record<string, number>): Metafile {
  const entries = Object.entries(inputs).map(([path, bytesInOutput]) => [path, { bytesInOutput }]);
  return {
    inputs: {},
    outputs: {
      'dist/a.js': { bytes: 1, inputs: Object.fromEntries(entries), imports: [], exports: [] },
    },
  };
}

test('finds the package of every bundled file, once, in either output', () => {
  const folders = packageFolders([
    metafile({
      'src/main.ts': 5,
      'node_modules/b/dist/x.js': 5,
      'node_modules/b/dist/y.js': 5,
      'node_modules/removed/index.js': 0,
      'node_modules/a/node_modules/@scope/c/index.js': 5,
    }),
    metafile({ 'node_modules/@scope/c/index.js': 5, 'node_modules/b/dist/x.js': 5 }),
  ]);

  assert.deepEqual(folders, [
    'node_modules/@scope/c', 'node_modules/a/node_modules/@scope/c', 'node_modules/b',
  ]);
});

test('lists each package once, sorted, with its licence text', () => {
  const b = {
    name: 'b', version: '1.0.0', licence: 'MIT',
    files: [{ name: 'LICENSE', text: '\nCopyright B\r\n\r\nPermission\n' }],
  };
  const text = renderNotices([
    b,
    { name: 'c', version: '3.0.0', licence: 'ISC', files: [] },
    { name: 'a', version: '2.0.0', licence: 'MIT', files: [{ name: 'LICENSE', text: 'A' }, { name: 'NOTICE', text: 'N' }] },
    { ...b },
  ]);
  const [intro, ...entries] = text.split(`\n\n${RULE}\n\n`);

  assert.match(intro!, /each under\nits own licence/);
  assert.deepEqual(entries, [
    'a@2.0.0\nLicence: MIT\n\nLICENSE:\n\nA\n\nNOTICE:\n\nN',
    'b@1.0.0\nLicence: MIT\n\nLICENSE:\n\nCopyright B\n\nPermission',
    'c@3.0.0\nLicence: ISC\n\nThe package ships no licence file.\n',
  ]);
});

test('the committed file covers every package both bundles name', () => {
  const read = (file: string): string => readFileSync(resolve(ROOT, 'dist', file), 'utf8');
  const committed = read('licenses.txt');

  // esbuild heads each module with a comment that gives its path
  const heads = ['index.js', 'cli.js'].flatMap((bundle) =>
    [...read(bundle).matchAll(/^\/\/ (node_modules\/\S+)$/gm)].map((found) => found[1]!));
  const folders = packageFolders([metafile(Object.fromEntries(heads.map((path) => [path, 1])))]);

  assert.ok(folders.length > 0, 'no package found in the bundles');
  for (const folder of folders) {
    const { name, version } = JSON.parse(
      readFileSync(resolve(ROOT, folder, 'package.json'), 'utf8'),
    ) as { name: string; version: string };
    assert.ok(committed.includes(`\n${name}@${version}\nLicence: `), `${name}@${version} is missing`);
  }
  assert.ok(!committed.includes(ROOT), 'the file holds an absolute path');
});
