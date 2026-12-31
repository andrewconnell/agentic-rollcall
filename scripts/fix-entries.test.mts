import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadCatalog } from '../src/catalog.ts';
import { GENERATED, renderFixes, rulesWithoutFix, writeFixes } from './fix-entries.mts';

const REPO_ROOT = resolve(import.meta.dirname, '..');

const entry = (rule: string, title: string) => `---
rule: ${rule}
description: Use when a test needs an entry.
applies: Every site.
needs: content
---

# ${title}

## Fix

Fix ${rule}.

## Check it worked

Check ${rule}.

## What we did here

Nothing.
`;
const title = (id: string) => loadCatalog().rules.find((rule) => rule.id === id)!.title;

function scratch(t: { after: (fn: () => void) => void }, files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'fixes-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
  return dir;
}

// CI's check of the committed bundles looks at dist/ only; this is the one for this file
test('the committed file is what the entries give', () => {
  assert.equal(readFileSync(GENERATED, 'utf8'), renderFixes(), 'catalog/fixes.generated.json is out of date: run npm run build');
});

test('the file holds the two parts of each entry, with the ids in order', (t) => {
  const dir = scratch(t, {
    'hsts.md': entry('hsts', title('hsts')),
    'auth-md.md': entry('auth-md', title('auth-md')),
  });
  assert.equal(renderFixes(dir), `{
  "auth-md": {
    "fix": "Fix auth-md.",
    "check": "Check auth-md."
  },
  "hsts": {
    "fix": "Fix hsts.",
    "check": "Check hsts."
  }
}
`);
});

// '-' sorts before '.', so the order of the file names is not this one
test('an id comes before a longer id that starts with it', (t) => {
  const dir = scratch(t, {
    'llms-txt-size.md': entry('llms-txt-size', title('llms-txt-size')),
    'llms-txt.md': entry('llms-txt', title('llms-txt')),
  });
  assert.deepEqual(Object.keys(JSON.parse(renderFixes(dir)) as object), ['llms-txt', 'llms-txt-size']);
});

test('an entry with CRLF line ends gives the same text', (t) => {
  const dir = scratch(t, { 'hsts.md': entry('hsts', title('hsts')).replaceAll('\n', '\r\n') });
  assert.deepEqual(JSON.parse(renderFixes(dir)), { hsts: { fix: 'Fix hsts.', check: 'Check hsts.' } });
});

test('a bad entry stops the build, and every problem is named', (t) => {
  const dir = scratch(t, {
    'hsts.md': entry('hsts', 'Another title'),
    'auth-md.md': entry('auth-md', title('auth-md')).replace('## Check it worked\n\nCheck auth-md.\n\n', ''),
  });
  assert.throws(() => renderFixes(dir), /auth-md\.md: the ## sections[\s\S]*hsts\.md: the first heading/);
});

test('the file is written only when it differs', (t) => {
  const file = join(scratch(t, {}), 'out.json');
  writeFixes(file);
  assert.equal(readFileSync(file, 'utf8'), renderFixes());
  const old = new Date(0);
  utimesSync(file, old, old);
  writeFixes(file);
  assert.equal(statSync(file).mtimeMs, 0);
  writeFileSync(file, '{}\n');
  writeFixes(file);
  assert.equal(readFileSync(file, 'utf8'), renderFixes());
});

// every entry goes into both bundles
test('the file stays small and holds nothing about this project', () => {
  const text = readFileSync(GENERATED, 'utf8');
  assert.ok(Buffer.byteLength(text) <= 300_000);
  assert.ok(!text.includes('What we did here'));
});

// ADR 0019. Whether a step tries something is for a reader to see, so these are named by hand
const TRIALS = [
  'a2a-agent-card', 'agent-skills-index', 'agent-task-access', 'api-errors', 'auth-md', 'keyboard-access',
  'personal-agent-protocol', 'webmcp-coverage', 'webmcp-safe-submit', 'webmcp-tools', 'widget-state',
];

test('a check that tries something does so on a test copy, never on the live site', () => {
  const parts = JSON.parse(renderFixes()) as Record<string, { check: string }>;
  const without = TRIALS.filter((id) => !/\btest copy\b[^.:]*\bnever on the live (site|one)\b/.test(parts[id]!.check));
  assert.deepEqual(without, [], `Check it worked names no test copy in: ${without.join(', ')}`);
});

test('every rule has a fix entry', () => {
  const without = rulesWithoutFix();
  assert.deepEqual(without, [], `No fix entry for: ${without.join(', ')}. `
    + 'Write catalog/fixes/<rule-id>.md as docs/catalog.md describes, then run: npm run build');
});

test("the file stays out of the action's archive", () => {
  const lines = readFileSync(join(REPO_ROOT, '.gitattributes'), 'utf8').split('\n');
  assert.ok(lines.includes('/catalog/fixes.generated.json export-ignore'));
});

// the build compares bytes, and a checkout on Windows must not change them
test('the entries and the file are checked out with LF line ends', () => {
  const lines = readFileSync(join(REPO_ROOT, '.gitattributes'), 'utf8').split('\n');
  assert.ok(lines.includes('/catalog/fixes/** eol=lf'));
  assert.ok(lines.includes('/catalog/fixes.generated.json eol=lf'));
});
