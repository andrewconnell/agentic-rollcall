// afdocs reads `../package.json` as it loads, to learn its own version.
// In a bundle that path is ours, or nothing. This esbuild plugin puts
// the version of the installed afdocs in place of both reads, and fails
// the build when an upgrade has moved them.
import type { Plugin } from 'esbuild';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const AFDOCS = resolve(import.meta.dirname, '../node_modules/afdocs');

const READS = {
  'version.js': {
    code: "require('../package.json').version",
    inline: (version: string) => JSON.stringify(version),
  },
  'http.js': {
    code: "JSON.parse(readFileSync(join(__dirname, '..', 'package.json'), 'utf8'))",
    inline: (version: string) => JSON.stringify({ version }),
  },
};

type File = keyof typeof READS;

export function inlineAfdocsVersion(file: File, source: string, version: string): string {
  const { code, inline } = READS[file];
  if (!source.includes(code)) {
    throw new Error(`afdocs/dist/${file} no longer contains: ${code}`);
  }
  return source.replace(code, () => inline(version));
}

export const afdocsVersion: Plugin = {
  name: 'inline-afdocs-version',
  setup(build) {
    const { version } = JSON.parse(readFileSync(resolve(AFDOCS, 'package.json'), 'utf8')) as {
      version: string;
    };
    const inlined = (file: File, path: string) =>
      inlineAfdocsVersion(file, readFileSync(path, 'utf8'), version);
    // checked up front, so an entry that does not import afdocs fails too
    for (const file of Object.keys(READS) as File[]) inlined(file, resolve(AFDOCS, 'dist', file));
    // matched by name, not by AFDOCS: esbuild gives the real path, which
    // differs when node_modules is a link
    build.onLoad({ filter: /[\\/]afdocs[\\/]dist[\\/](version|http)\.js$/ }, ({ path }) => ({
      contents: inlined(basename(path) as File, path),
      loader: 'js',
    }));
  },
};
