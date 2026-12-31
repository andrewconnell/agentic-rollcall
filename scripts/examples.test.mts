import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { load as yamlLoad } from 'js-yaml';
import { parseAcceptFile } from '../src/accept.ts';
import { loadCatalog } from '../src/catalog.ts';
import { parseOwnConfig } from '../src/own/config.ts';

// The files in examples/ are what people copy, and the README is what
// they read first. An example that passes an input the Action does not
// read, or a table that names a default the Action does not have, sends
// a stranger wrong without any error.

const REPO_ROOT = resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(REPO_ROOT, file), 'utf8');

const ACTION = 'andrewconnell/agentic-rollcall@';
const ACTION_LINE = /uses: andrewconnell\/agentic-rollcall@<commit-sha> # vX\.Y\.Z$/;

interface Step {
  uses?: string;
  if?: string;
  with?: Record<string, unknown>;
  env?: Record<string, string>;
}

interface Workflow {
  on: { schedule?: Array<{ cron: string }> };
  permissions?: Record<string, string>;
  jobs: Record<string, { steps: Step[] }>;
}

const action = yamlLoad(read('action.yml')) as {
  inputs: Record<string, { required?: boolean; default?: string }>;
  outputs: Record<string, unknown>;
};
const weekly = yamlLoad(read('examples/weekly-scan.yml')) as Workflow;
const steps = Object.values(weekly.jobs).flatMap((job) => job.steps);
const scan = steps.filter((step) => step.uses?.startsWith(ACTION));

const undeclared = (given: Record<string, unknown>) =>
  Object.keys(given).filter((name) => !(name in action.inputs));

/** The rows of the first table under a `## heading` of the README, without backticks. */
function table(heading: string): string[][] {
  const section = read('README.md').split(/^## /m).find((part) => part.startsWith(`${heading}\n`));
  assert.ok(section, `the README has no "${heading}" section`);
  const all = section.split('\n');
  const from = all.findIndex((line) => line.startsWith('|'));
  const to = all.findIndex((line, i) => i > from && !line.startsWith('|'));
  const lines = all.slice(from, to);
  return lines.slice(2).map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim().replaceAll('`', '')));
}

test('there are the four examples', () => {
  assert.deepEqual(readdirSync(join(REPO_ROOT, 'examples')).sort(),
    ['accept.yml', 'afdocs-config.yml', 'rollcall.yml', 'weekly-scan.yml']);
});

test('npm run lint:workflows lints the example workflow', () => {
  const { scripts } = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
  assert.match(scripts['lint:workflows']!, / examples\/weekly-scan\.yml\b/);
  assert.match(scripts['lint:workflows']!, / \.github\/workflows\/\*\.yml\b/);
});

test('weekly-scan.yml runs once a week and can only read', () => {
  const crons = weekly.on.schedule!.map((entry) => entry.cron);
  assert.equal(crons.length, 1);
  assert.match(crons[0]!, /^\d+ \d+ \* \* [0-6]$/);
  assert.deepEqual(weekly.permissions, { contents: 'read' });
});

test('weekly-scan.yml passes only inputs action.yml declares, and the required ones', () => {
  assert.equal(scan.length, 1);
  const given = scan[0]!.with!;
  assert.deepEqual(undeclared(given), []);
  const required = Object.entries(action.inputs).filter(([, input]) => input.required).map(([name]) => name);
  assert.deepEqual(required.filter((name) => !(name in given)), []);
});

test('weekly-scan.yml keeps the report folder, also after a failed scan', () => {
  const upload = steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'))!;
  assert.equal(upload.if, 'always()');
  assert.equal(upload.with!['path'], scan[0]!.with!['output-dir'] ?? action.inputs['output-dir']!.default);
});

test('weekly-scan.yml keeps the readable report as a file that a browser opens', () => {
  const upload = steps.filter((step) => step.uses?.startsWith('actions/upload-artifact@'))[1]!;
  assert.equal(upload.if, 'always()');
  assert.equal(upload.with!['archive'], false);
  assert.equal(upload.with!['path'], `${action.inputs['output-dir']!.default}/report.html`);
});

test('every example names the action by a commit SHA placeholder, and pins the others', () => {
  for (const file of ['README.md', 'examples/weekly-scan.yml']) {
    const uses = read(file).split('\n').filter((line) => /^\s*(?:-\s+)?uses:/.test(line));
    assert.ok(uses.some((line) => line.includes(ACTION)), `${file} never uses the action`);
    const loose = uses.filter((line) => !(line.includes(ACTION)
      ? ACTION_LINE.test(line)
      : /uses: [\w./-]+@[0-9a-f]{40} # v\d[\w.-]*$/.test(line)));
    assert.deepEqual(loose, [], file);
  }
});

test('the README workflow steps pass only inputs action.yml declares', () => {
  const blocks = [...read('README.md').matchAll(/^```yaml\n([\s\S]*?)^```$/gm)].map((m) => yamlLoad(m[1]!));
  const given = blocks
    .flatMap((block) => (Array.isArray(block) ? (block as Step[]) : []))
    .filter((step) => step.uses?.startsWith(ACTION))
    .map((step) => step.with!);
  assert.ok(given.length > 0, 'the README shows no step that uses the action');
  for (const inputs of given) assert.deepEqual(undeclared(inputs), []);
});

test('the add-ons block of the README parses, and its step takes the key from a secret, in env', () => {
  const blocks = [...read('README.md').matchAll(/^```yaml\n([\s\S]*?)^```$/gm)].map((m) => m[1]!);
  const configs = blocks.filter((block) => /^addons:/m.test(block));
  assert.equal(configs.length, 1);
  assert.deepEqual(parseOwnConfig('README.md', configs[0]!, loadCatalog()).addons, { ahrefs: { project: 1234567 } });

  const withKey = blocks.filter((block) => block.includes('AHREFS_API_KEY'));
  assert.equal(withKey.length, 1);
  const [step] = yamlLoad(withKey[0]!) as Step[];
  assert.deepEqual(step!.env, { AHREFS_API_KEY: '${{ secrets.AHREFS_API_KEY }}' });
  assert.equal(step!.with!['config'], 'rollcall.yml');
  assert.ok(!JSON.stringify(step!.with).includes('AHREFS'));
});

test('the README inputs table matches action.yml', () => {
  const declared = Object.entries(action.inputs).map(([name, input]) => [
    name,
    input.required ? 'required' : input.default === '' ? 'empty' : input.default,
  ]);
  assert.deepEqual(table('Inputs').map(([name, value]) => [name, value]), declared);
});

test('the README outputs table matches action.yml', () => {
  assert.deepEqual(table('Outputs').map(([name]) => name), Object.keys(action.outputs));
});

test('afdocs-config.yml has only the keys the adapter reads, with tagged pages', () => {
  const config = yamlLoad(read('examples/afdocs-config.yml')) as {
    url: string;
    pages: Array<{ url: string; tag?: string }>;
    options: Record<string, unknown>;
  };
  assert.deepEqual(Object.keys(config).sort(), ['options', 'pages', 'url']);
  assert.equal(config.url, 'https://example.com');
  assert.equal(Object.keys(config.options).length, 1);
  assert.ok(config.pages.length > 1);
  for (const page of config.pages) {
    assert.ok(page.url.startsWith('https://example.com/'), page.url);
    // with any tag, the report names failing pages for tagged pages only
    assert.ok(page.tag, `${page.url} has no tag`);
  }
});

// a renamed rule id, or a pin on a scanner that no longer checks the rule,
// fails here and not in a caller's run
test('accept.yml parses against the bundled catalog, with a plain entry, a pin and a list', () => {
  const entries = parseAcceptFile('examples/accept.yml', read('examples/accept.yml'), loadCatalog());
  assert.deepEqual(entries.map((entry) => Object.values(entry.pin ?? {}).map((messages) => messages.length)), [[], [1], [2]]);
});

test('the accept file in the README parses too, and is the one in examples/', () => {
  const blocks = [...read('README.md').matchAll(/^```yaml\n(accept:\n[\s\S]*?)^```$/gm)].map((m) => m[1]!);
  assert.equal(blocks.length, 1);
  assert.deepEqual(
    parseAcceptFile('README.md', blocks[0]!, loadCatalog()),
    parseAcceptFile('examples/accept.yml', read('examples/accept.yml'), loadCatalog()),
  );
});

// an unknown key, profile or rule id throws; the counts catch a key that was dropped
test('rollcall.yml parses against the bundled catalog, with every key', () => {
  const config = parseOwnConfig('examples/rollcall.yml', read('examples/rollcall.yml'), loadCatalog());
  assert.deepEqual(Object.entries(config).filter(([, value]) => value === null), []);
  assert.ok(config.pages!.list.length > 0);
  assert.ok(config.pages!.sitemap!.include.length > 0);
  assert.ok(config.exclude.length > 0);
});

// the block is a comment because a copy without a key names an add-on that cannot run
test('the add-ons block of rollcall.yml parses once it is no comment', () => {
  const lines = read('examples/rollcall.yml').trimEnd().split('\n');
  const block = lines.slice(lines.indexOf('# addons:'));
  assert.ok(block.length > 1 && block.every((line) => line.startsWith('# ')), block.join('\n'));
  const content = ['site: https://example.com', ...block.map((line) => line.slice(2))].join('\n');
  const { addons } = parseOwnConfig('examples/rollcall.yml', content, loadCatalog());
  assert.deepEqual(Object.keys(addons), ['ahrefs']);
});
