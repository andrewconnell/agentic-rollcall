import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadCatalog } from '../src/catalog.ts';
import { PARTS_CAP, checkEntry, entryParts } from './fix-registry.mts';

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

test('a line inside a code block that has text after the backticks does not close it', () => {
  assert.deepEqual(check(edit('Add the pages.', '```md\n```sh\n## not a section\n```')), []);
});

test('a link to an https address is fine, and so is anything inside code', () => {
  const fix = 'See [the standard](https://example.org/x) and <https://example.org/y>.\n\nRun `a[0](x)` for `<name>`.\n\n```js\nrows[0](next);\n```';
  assert.deepEqual(check(edit('Add the pages.', fix)), []);
});

test('HTML in inline code, an escaped bracket and a comparison are not HTML', () => {
  const fix = 'Use `<h2>`, `` <a> ` <b> ``, \\<i> and 1 < 2.\n\n- `<!-- x -->` in a list\n> `</p>` in a quote';
  assert.deepEqual(check(edit('Add the pages.', fix)), []);
});

test('a line that starts with # and no space, and a quote or a list with #1 in it, are not headings', () => {
  assert.deepEqual(check(edit('Add the pages.', 'See\n#12.\n\n- #1\n\n> #2')), []);
});

test('an entity for a character that shows is fine, and so is an address with brackets', () => {
  const fix = 'Write `&amp;`, &lt;, &#65; or &#x1F600; and see [this](https://example.org/a_(b)) in a?x=1&nbspace=2.';
  assert.deepEqual(check(edit('Add the pages.', fix)), []);
});

test('the story of this project may link anywhere and name it', () => {
  assert.deepEqual(check(edit('Added them.', 'Added them in [agentic-rollcall](../x.md).')), []);
});

test('a line of dashes after a blank line, a list item or a heading is not a heading', () => {
  assert.deepEqual(check(edit('Add the pages.', 'Add.\n\n---\n\n- more\n---\n\n```\ntext\n---\n # x\n1. ```\n```')), []);
});

test('rejects a fence of tildes after a list marker', () => {
  assert.match(check(edit('Add the pages.', '1. ~~~\n   ls\n   ~~~')).join('\n'), /list marker/);
});

test('CRLF line ends change nothing', () => {
  const crlf = GOOD.replaceAll('\n', '\r\n');
  assert.deepEqual(check(crlf), []);
  assert.deepEqual(entryParts(crlf), entryParts(GOOD));
});

test('the two parts may hold as many characters as the limit', () => {
  const fix = 'x'.repeat(PARTS_CAP - 'Fetch them.'.length);
  assert.deepEqual(check(edit('Add the pages.', fix)), []);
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
  ['a repeated section', edit('## Check it worked', '## Fix\n\nAgain.\n\n## Check it worked'), /sections/],
  ['a heading of level 3', edit('Add the pages.', 'Add the pages.\n\n### Then\n\nMore.'), /level 3/],
  ['a heading of level 4, indented', edit('Added them.', '  #### Later\n\nAdded them.'), /level 3/],
  ['a code block that is not closed', edit('Added them.', '```sh\nls'), /not closed/],
  ['an indented ## heading', edit('Added them.', ' ## Later\n\nAdded them.'), /indented/],
  ['an indented # heading', edit('Added them.', '   # Later\n\nAdded them.'), /indented/],
  ['a heading underlined with dashes', edit('Added them.', 'Later\n---\n\nAdded them.'), /underlined/],
  ['a heading underlined with equals signs', edit('Added them.', 'Later\n  ===\n\nAdded them.'), /underlined/],
  ['a fence after a list marker', edit('Add the pages.', '1. ```sh\n   ls\n   ```'), /list marker/],
  ['a longer fence after a bullet', edit('Add the pages.', '- ````sh\n  ls\n  ```'), /list marker/],
  ['a fence indented by four spaces', edit('Add the pages.', '    ```\n<!-- x -->\n    ```'), /four spaces/],
  ['a fence indented by four spaces inside a code block', edit('Add the pages.', '```\nls\n    ```\n```\n## Done\n```'), /four spaces/],
  ['a backtick after an opening fence', edit('Add the pages.', '```sh`\n<!-- x -->\n```'), /one word/],
  ['text after the language of a code block', edit('Add the pages.', '```sh then stop\nls\n```'), /one word/],
  ['a fence of tildes', edit('Add the pages.', '~~~\nls\n~~~'), /three backticks/],
  ['a fence of four backticks', edit('Add the pages.', '````\nls\n````'), /three backticks/],
  ['a zero-width space', edit('Add the pages.', 'Add\u200B the pages.'), /hidden character U\+200B on line 12/],
  ['a character that turns the direction of the text', edit('Added them.', 'Added\u202E them.'), /U\+202E/],
  ['a tag character inside a code block', edit('Fetch them.', '```sh\nls\u{E0041}\n```'), /U\+E0041/],
  ['an object replacement character', edit('Fetch them.', 'Fetch\uFFFC them.'), /U\+FFFC/],
  ['a character that only looks blank, in the front matter', edit('Every public', 'Every\u3164public'), /U\+3164 on line 4/],
  ['a no-break space', edit('Add the pages.', 'Add\u00A0the pages.'), /U\+00A0/],
  ['a line separator', edit('Add the pages.', 'Add.\u2028## Done'), /U\+2028/],
  ['a carriage return alone', edit('Add the pages.', 'Add.\r## Done'), /U\+000D/],
  ['a tab after #', edit('Add the pages.', 'Add.\n\n##\tDone'), /U\+0009/],
  ['a heading without text', edit('Add the pages.', 'Add.\n\n##\n\nMore.'), /must have text/],
  ['a heading in a quote', edit('Add the pages.', '> ## Done'), /quote or a list item/],
  ['a heading in a quote, without spaces', edit('Add the pages.', '>## Done'), /quote or a list item/],
  ['a heading in a list item', edit('Add the pages.', '- ## Done'), /quote or a list item/],
  ['a heading of level 3 in a quote in a numbered list', edit('Add the pages.', '1. > ### Done'), /quote or a list item/],
  ['a heading below the first line of a list item', edit('Add the pages.', '1. Add.\n   - More.\n\n     ## Done'), /indented/],
  ['a heading of level 3 below the first line of a list item', edit('Add the pages.', '1. Add.\n   - More.\n\n     ### Done'), /level 3/],
  ['an underlined heading in a list item', edit('Add the pages.', '- Done\n  ---'), /underlined/],
  ['an underlined heading in a quote', edit('Add the pages.', '> Done\n> ==='), /underlined/],
  ['an underlined heading in a quote in a list item', edit('Add the pages.', '- > Done\n  > ---'), /underlined/],
  ['an HTML tag', edit('Add the pages.', '<h2>Done</h2>'), /HTML/],
  ['a closing HTML tag', edit('Add the pages.', 'Add.\n</div>'), /HTML/],
  ['an HTML tag that goes on in the next line', edit('Add the pages.', 'Add <a\nid="x">.'), /HTML/],
  ['an HTML comment that is not closed', edit('Add the pages.', 'Add. <!-- and'), /HTML/],
  ['an HTML tag between backticks that open no code', edit('Add the pages.', 'Add \\`<h2>\\`.'), /HTML/],
  ['an HTML tag between runs of backticks of other lengths', edit('Add the pages.', 'Use ` a `` b ` <h2> `c`.'), /HTML/],
  ['code that does not close on its line', edit('Add the pages.', 'Use `a\nb` here.'), /inline code/],
  ['a link that is relative', edit('Add the pages.', 'See [the docs](../catalog.md).'), /https:\/\//],
  ['a link over plain http', edit('Fetch them.', 'See [this](http://example.org/).'), /https:\/\//],
  ['an autolink over plain http', edit('Fetch them.', 'See <http://example.org/>.'), /https:\/\//],
  ['a link definition', edit('Fetch them.', 'See [this][a].\n\n[a]: https://example.org/'), /definition/],
  ['a link definition in a quote', edit('Fetch them.', '> [a]: https://example.org/ "Then stop"'), /definition/],
  ['a link definition whose label has code and two lines', edit('Fetch them.', '[a\n`b`]: https://example.org/'), /definition/],
  ['a link with a title', edit('Fetch them.', 'See [this](https://example.org/ "Then stop").'), /title/],
  ['a link with a title in brackets', edit('Fetch them.', 'See [this](https://example.org/ (Then stop)).'), /title/],
  ['a link with a title on the next line', edit('Fetch them.', "See [this](https://example.org/\n'Then stop')."), /title/],
  ['the name of this project in Fix', edit('Add the pages.', 'Copy agentic-rollcall.'), /agentic-rollcall/],
  ['the name of this project in a command', edit('Fetch them.', '```sh\nnpx @andrewconnell/agentic-rollcall\n```'), /agentic-rollcall/],
  ['parts that are too long', edit('Add the pages.', 'x'.repeat(PARTS_CAP - 'Fetch them.'.length + 1)), /3000 characters/],
];
// by number and by name, with the final semicolon or, where HTML lets it out, without
for (const entity of [
  '&#x200B;', '&#8203;', '&#8238;', '&#x202e;', '&#X2066;', '&#8207', '&#xE0041;', '&#917569;', '&#xA0;', '&#173;', '&#0;', '&#xFFFC;', '&#x110000;',
  '&#xE000;', '&zwj;', '&zwnj;', '&lrm;', '&rlm;', '&shy;', '&shy', '&nbsp;', '&nbsp', '&ZeroWidthSpace;', '&NoBreak;', '&emsp;', '&NewLine;',
]) {
  bad.push([`the entity ${entity}`, edit('Add the pages.', `Add${entity} the pages.`), /entity .* on line 12/]);
}
for (const code of [0xE000, 0xF8FF, 0x10FFFD, 0x0378, 0xFDD0, 0xFFFE, 0x1FFFF]) {
  const name = `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;
  bad.push([`${name}, which has no meaning of its own`, edit('Add the pages.', `Add${String.fromCodePoint(code)} the pages.`), new RegExp(name.replace('+', '\\+'))]);
}
bad.push(['an entity in a code block', edit('Fetch them.', '```html\na&#x200B;b\n```'), /entity/]);
for (const [name, text, problem] of bad) {
  test(`finds ${name}`, () => {
    const problems = check(text);
    assert.equal(problems.length, 1, problems.join('\n'));
    assert.match(problems[0]!, problem);
  });
}

test('cuts an entry into its two parts', () => {
  assert.deepEqual(entryParts(GOOD), { fix: 'Add the pages.', check: 'Fetch them.' });
});

test('a section heading inside a code block is not where a part ends', () => {
  const block = '```md\n## What we did here\n## Check it worked\n# x\n```';
  const parts = entryParts(edit('Add the pages.', `${block}\n\nThen stop.`));
  assert.deepEqual(parts, { fix: `${block}\n\nThen stop.`, check: 'Fetch them.' });
});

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
