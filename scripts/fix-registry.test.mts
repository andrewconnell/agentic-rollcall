import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadCatalog } from '../src/catalog.ts';
import { checkEntry } from './fix-registry.mts';

const REPO_ROOT = resolve(import.meta.dirname, '..');
const FIXES = join(REPO_ROOT, 'catalog', 'fixes');

const titles = new Map([['trust-pages', 'The site says who is behind it']]);
const GOOD = `---
rule: trust-pages
description: Use when a scan says that a site does not say who is behind it.
applies: Every public site.
needs: content
---

# The site says who is behind it

## Fix

Add the pages.

## Check it worked

Fetch them.

## What we did here

Added them.
`;
const check = (text: string, file = 'trust-pages.md') => checkEntry(file, text, titles);
const edit = (from: string, to: string) => {
  assert.ok(GOOD.includes(from), `${from} is not in the good entry`);
  return GOOD.replace(from, to);
};

test('a complete entry has no problems', () => {
  assert.deepEqual(check(GOOD), []);
});

test('a heading inside a code block is not a section', () => {
  assert.deepEqual(check(edit('Add the pages.', '```sh\n## not a section\n# nor a title\n```')), []);
});

const bad: Array<[name: string, text: string, problem: RegExp]> = [
  ['no front matter', GOOD.slice(4), /front matter/],
  ['front matter that is not YAML, and says why', edit('applies: Every', 'applies: Every: x'), /front matter.*mapping/s],
  ['front matter that is not a mapping', GOOD.replace(/^---\n[\s\S]*?\n---/, '---\n- a\n---'), /front matter/],
  ['an unknown rule', edit('rule: trust-pages', 'rule: no-such-rule'), /no-such-rule is not a rule/],
  ['a missing field', edit('applies: Every public site.\n', ''), /applies/],
  ['an empty field', edit('applies: Every public site.', 'applies:'), /applies/],
  ['an unknown field', edit('needs: content', 'needs: content\njob: site-pages'), /unknown field job/],
  ['another value for needs', edit('needs: content', 'needs: magic'), /needs/],
  ['a heading that is not the title of the rule', edit('# The site says', '# Our site says'), /heading/],
  ['a title that is not the first heading', `${GOOD.replace('# The site says who is behind it\n\n', '')}\n# The site says who is behind it\n`, /heading/],
  ['a missing section', edit('## Check it worked\n\nFetch them.\n\n', ''), /sections/],
  ['an extra section', `${GOOD}\n## Notes\n\nMore.\n`, /sections/],
  ['sections in another order', edit('## Fix', '## X').replace('## Check it worked', '## Fix').replace('## X', '## Check it worked'), /sections/],
  ['an empty section', edit('Fetch them.\n', ''), /Check it worked is empty/],
];
for (const [name, text, problem] of bad) {
  test(`finds ${name}`, () => {
    const problems = check(text);
    assert.equal(problems.length, 1, problems.join('\n'));
    assert.match(problems[0]!, problem);
  });
}

test('finds a file name that is not the id of the rule', () => {
  assert.match(check(GOOD, 'trust-page.md').join('\n'), /file name/);
});

test('every entry in catalog/fixes is valid', () => {
  const real = new Map(loadCatalog().rules.map((rule) => [rule.id, rule.title]));
  const files = readdirSync(FIXES);
  assert.ok(files.length > 0);
  assert.deepEqual(files.flatMap((file) => checkEntry(file, readFileSync(join(FIXES, file), 'utf8'), real)), []);
});

// a `uses:` step downloads the archive on every run and never reads an entry
test("the entries stay out of the action's archive", () => {
  const lines = readFileSync(join(REPO_ROOT, '.gitattributes'), 'utf8').split('\n');
  assert.ok(lines.includes('/catalog/fixes export-ignore'));
});
