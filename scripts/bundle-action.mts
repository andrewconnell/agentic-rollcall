// Bundles the Action (src/main.ts) into dist/index.js and the CLI
// (src/cli.ts) into dist/cli.js, with everything they import. Both are
// committed, because GitHub runs the repository as is and a JavaScript
// Action cannot run TypeScript. The licence notices of the packages in
// them go to dist/licenses.txt. `npm run build` runs this; CI fails
// when a committed file in dist/ differs from a fresh one. The fix
// entries go to catalog/fixes.generated.json first, which the bundles
// import; a guard test fails when that committed file is stale.
import { build, type BuildOptions } from 'esbuild';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeFixes } from './fix-entries.mts';
import { afdocsVersion } from './inline-afdocs-version.mts';
import { notices } from './third-party-notices.mts';

const ROOT = resolve(import.meta.dirname, '..');

// some dependencies are CommonJS and `require` Node's built-ins, which an
// ES module cannot do by itself
const REQUIRE = [
  "import { createRequire as bannerCreateRequire } from 'node:module';",
  'const require = bannerCreateRequire(import.meta.url);',
].join(' ');

const shared = {
  // the paths esbuild writes into the bundles are relative to this
  absWorkingDir: ROOT,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  legalComments: 'eof',
  logLevel: 'warning',
  metafile: true,
  plugins: [afdocsVersion],
} satisfies BuildOptions;

writeFixes();
const action = await build({
  ...shared,
  entryPoints: ['src/main.ts'],
  outfile: 'dist/index.js',
  banner: { js: REQUIRE },
});
const cli = await build({
  ...shared,
  entryPoints: ['src/cli.ts'],
  outfile: 'dist/cli.js',
  banner: { js: `#!/usr/bin/env node\n${REQUIRE}` },
});

writeFileSync(
  resolve(ROOT, 'dist/licenses.txt'),
  notices([action.metafile, cli.metafile], ROOT),
);
