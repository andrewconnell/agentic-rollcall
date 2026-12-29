// The licence notices of the packages esbuild puts in the bundles. Their
// licences ask that the notice travels with every copy, and the committed
// dist/ is a copy. scripts/bundle-action.mts writes the result to
// dist/licenses.txt.
import type { Metafile } from 'esbuild';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface BundledPackage {
  name: string;
  version: string;
  licence: string;                              // the identifier in its package.json
  files: Array<{ name: string; text: string }>; // the licence files it ships
}

const LICENCE_FILE = /^(?:licen[cs]e|copying|notice)(?:-[\w.-]+?)?(?:\.(?:md|markdown|txt))?$/i;
const PACKAGE_FOLDER = /^.*(?:^|\/)node_modules\/(?:@[^/]+\/)?[^/]+/;
const RULE = '-'.repeat(72);

// by code unit, so the order does not depend on the machine's locale
function compare(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}

// The folder of every package with code in an output, each once. An
// input that tree shaking removed whole is not in the bundle.
export function packageFolders(metafiles: Metafile[]): string[] {
  const inputs = metafiles.flatMap(({ outputs }) =>
    Object.values(outputs).flatMap((output) => Object.entries(output.inputs)));
  const folders = inputs
    .filter(([, { bytesInOutput }]) => bytesInOutput > 0)
    .flatMap(([path]) => PACKAGE_FOLDER.exec(path)?.[0] ?? []);
  return [...new Set(folders)].sort(compare);
}

export function readPackage(folder: string): BundledPackage {
  const { name, version, license } = JSON.parse(
    readFileSync(join(folder, 'package.json'), 'utf8'),
  ) as { name: string; version: string; license?: unknown };
  // a bundle must not ship a package nobody can tell the licence of
  if (typeof license !== 'string') throw new Error(`${name}@${version} names no licence`);
  const files = readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENCE_FILE.test(entry.name))
    .map((entry) => entry.name)
    .sort(compare)
    .map((file) => ({ name: file, text: readFileSync(join(folder, file), 'utf8') }));
  return { name, version, licence: license, files };
}

function notice({ name, version, licence, files }: BundledPackage): string {
  const texts = files.length === 0
    ? ['The package ships no licence file.']
    : files.map((file) => `${file.name}:\n\n${file.text.replaceAll('\r\n', '\n').trim()}`);
  return [`${name}@${version}`, `Licence: ${licence}`, '', texts.join('\n\n')].join('\n');
}

export function renderNotices(packages: BundledPackage[]): string {
  const sorted = [...new Map(packages.map((item) => [`${item.name}@${item.version}`, item])).values()]
    .sort((a, b) => compare(a.name, b.name) || compare(a.version, b.version));
  const intro = 'The bundles in this folder contain code from the packages below, each under\n'
    + 'its own licence. scripts/bundle-action.mts writes this file.';
  return `${[intro, ...sorted.map(notice)].join(`\n\n${RULE}\n\n`)}\n`;
}

export function notices(metafiles: Metafile[], root: string): string {
  return renderNotices(packageFolders(metafiles).map((folder) => readPackage(resolve(root, folder))));
}
