# Docs profile checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every rule of the `docs` profile a check in the own scanner, so that a run with `--profile docs` has no rule under "not checked yet".

**Architecture:** One module per rule in `src/rules/`, under the rule's id. The rules about markdown all judge one copy of a page's markdown, which a shared helper finds, reads once per page and splits into prose and fenced code. Three more helpers serve the rest: the panels of tabs and accordions, the signs of developer documentation, and the site's sitemap pages. The engine and the fetcher do not change.

**Tech Stack:** TypeScript (erasable syntax, `strict`), Node 24, Vitest with the 100% coverage gate, `node-html-parser`, esbuild bundles in `dist/`. No new dependency.

**Spec:** [`docs/specs/issue-044-20261230-own-scanner-design.md`](../../specs/issue-044-20261230-own-scanner-design.md). This plan is the `docs` part of step 2 of its "Steps" ([#47](https://github.com/andrewconnell/agentic-rollcall/issues/47), epic [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)). It builds on the `content` part ([#46](https://github.com/andrewconnell/agentic-rollcall/issues/46)).

## Global Constraints

- Never open or copy from `github.com/isagentready/isagentready`. A check follows the standards in its rule's `references` and the rule's own `description`. `node_modules/afdocs/` is MIT and may be read, but code, messages and descriptions here are our own words, with no run of four or more words shared with a scanner's text.
- The rule's `description` in `catalog/rules.json` is what a site owner is held to. Each task edits the descriptions it lists under "Catalog text". Code, table and description must agree.
- A false `fail` is worse than a false `pass`. When a page or a file could be fine and the check cannot tell, the verdict is `warn`, `pass` or `skip`, as the tables say.
- A rejected request, status 429, status 500 or above, or a file over 5 MB gives `error`, by throwing. The only exceptions are written in the decisions under a table.
- Requests go only through `ctx.fetcher`, and all are GET. Its limits stay: 4 at once, 100 ms between requests to one host, 20 seconds, 5 MB, 10 redirects.
- Every walk over a page, a markdown text or a JSON value is iterative and linear in its size. No check climbs `parentNode` for each element. No regular expression may backtrack over a hostile body.
- `any` only with a `// reason:` comment. Parsed JSON is `unknown` and is narrowed with `isObject` from `src/adapters/shared.ts`.
- Relative imports name the `.ts` file. `npm run test:coverage` stays at 100%.
- Register each check in `CHECKS` in `src/rules/index.ts`, and remove its id from `scripts/unchecked-rules.txt`. Add each check that judges pages to the list in `test/rules/page-checks.test.ts`, in the order of `CHECKS`.
- The default of `scanners` and `schemaVersion: 1` do not change. Snapshots in `test/render/__snapshots__/` may change only where they print a description that a task edits. After `npx vitest run -u`, read that diff.
- `README.md` lists no thresholds or counts of rules. Thresholds are in the descriptions.
- After any change under `src/` or `catalog/`: `npm run build`, and commit `dist/` with it.
- Commit messages are Conventional Commits with the footer `related #47`. Ordered lists in markdown use `1.` for every item.
- Work is committed on the branch that the dispatch names, stacked on `claude/issue-046-content-checks`.
- Out of scope: checks of rules that are not in the `docs` profile, new rules, fix prompts, add-ons, and the change to the catalog canary.

## Review Focus

- **Markdown as real generators write it:** front matter, `<Tabs>` and `<Tab>` elements with indented fences, a four-backtick fence around a three-backtick one, a fence in a list or a quote, Windows line ends. None may be reported as an open fence, and no link in code may be judged. (Tasks 1 and 2)
- **A site that answers 200 for every address,** with one HTML shell, one JSON body, or one markdown "not found" text. No markdown copy, skills index or documentation page may be found there. (Tasks 1, 5 and 6)
- **Markdown that differs from the HTML only in form:** links, "Copy" buttons, tables, tab labels, and Chinese or Japanese text without spaces. `markdown-parity` may not fail it. (Task 3)
- **A curated `llms.txt`,** one that is split into several files, and a sitemap with ten languages or versions of each page. `llms-txt-coverage` may not count a translation as missing. (Task 4)
- **A site with no developer product at all,** such as a blog scanned with `all`. `developer-docs-linked`, `docs-pages-structured` and `sdk-or-cli` skip it. (Task 5)

---

## File structure

| File | Responsibility |
| --- | --- |
| `src/own/markdown.ts` | Gains the reader of markdown text, links with their position, and the announced address |
| `src/own/markdown-copy.ts` | The markdown version of a page, found and read once, and the frame of a check that judges it |
| `src/own/check.ts` | Gains `isEarly` and `MISSING_PATH` |
| `src/own/links.ts` | Web addresses out of a list of links, and an even sample of a list |
| `src/own/panels.ts` | The panels of tabs and accordions |
| `src/own/sitemaps.ts` | Which sitemaps a site has |
| `src/own/pages.ts` | Exports the reading of sitemap pages |
| `src/own/developer.ts` | Links to developer documentation, and the signs of it |
| `src/own/link-header.ts` | The `Link` header |
| `src/rules/<rule-id>.ts` | One check per rule |
| `catalog/rules.json` | Thresholds and scope of the checks in the descriptions |
| `test/own/*`, `test/rules/*` | Tests, mirroring `src/` |

---

### Task 1: The markdown version of a page

**Files:**
- Create: `src/own/markdown-copy.ts`, `src/own/links.ts`, `src/own/link-header.ts`
- Modify: `src/own/markdown.ts`, `src/own/check.ts`, `src/rules/markdown-urls.ts` (its `announced` moves), `src/rules/llms-txt-links-resolve.ts` (its `spread` and `linksOf` move), `src/rules/missing-pages-return-404.ts` and `src/rules/trust-pages.ts` (import `MISSING_PATH`)
- Test: `test/own/markdown.test.ts`, `test/own/markdown-copy.test.ts`, `test/own/links.test.ts`, `test/own/link-header.test.ts`, `test/own/check.test.ts`

**Interfaces:**
- Consumes: `markdownAt`, `negotiated`, `markdownFrom`, `markdownKind` (`src/own/markdown.ts`); `elements`, `pageHtml`, `tagOf`, `Page`, `SiteContext`, `Check`, `Finding`.
- Produces:

```ts
// src/own/check.ts
export const MISSING_PATH: string;                                // moved from missing-pages-return-404.ts, same value
export const isEarly: (before: number, all: number) => boolean;   // before <= 5_000 || before <= all * 0.1, in characters

// src/own/markdown.ts
export interface MarkdownLine {
  kind: 'text' | 'code' | 'fence' | 'raw' | 'front';
  text: string;            // as written, without its line end
  start: number;           // where it starts in the source, as a string index
}
export interface Fence {
  line: number;            // of its opener, counted from 1
  info: string;            // what follows the opener, trimmed
  closed: boolean;
  doubtful: boolean;       // the opener is indented by 4 or more columns outside a list
}
export interface MarkdownText { lines: MarkdownLine[]; fences: Fence[] }
export function readMarkdown(text: string): MarkdownText;
export interface MarkdownLink { text: string; address: string; start: number; form: 'inline' | 'reference' | 'bare' | 'html' }
export function linksOf(markdown: MarkdownText): MarkdownLink[];  // in document order, repeats kept, images left out
export function plainText(markdown: MarkdownText): string;        // what a reader sees, code included
export function announcedMarkdown(page: Page): URL | null;        // moved from markdown-urls.ts

// src/own/markdown-copy.ts
export interface MarkdownCopy { url: string; response: Fetched; text: string; markdown: MarkdownText }   // `url` is the final one
export function markdownCopy(page: Page, ctx: SiteContext): Promise<MarkdownCopy | null>;
export function copyCheck(
  rule: string, judge: (copy: MarkdownCopy, ctx: SiteContext, pageUrl: string) => Finding | Promise<Finding>,
): Check;

// src/own/links.ts
export function webAddresses(addresses: string[], base: string): string[];   // `linksOf` of llms-txt-links-resolve.ts, moved
export function evenly<T>(items: T[], limit: number): T[];                   // `spread` of llms-txt-links-resolve.ts, moved

// src/own/link-header.ts
export interface HeaderLink { target: string; rels: string[]; type: string }   // rels and type in lower case; '' for no type
export function readLinkHeader(value: string): HeaderLink[];
```

- `readLinkHeader` follows RFC 8288 in one pass: a `,` or `;` in `<...>` or in a quoted string separates nothing, parameter names are read in any letter case, a value may be quoted or not, only the first `rel` counts, and it may hold several relations. A part without `<...>` is left out.

**`readMarkdown`, in one pass over the lines:**

- Lines end at `\r\n`, `\n` or `\r`. A byte order mark at the start is dropped.
- **Front matter:** the first line is `---`, and one of the next 200 lines is `---` or `...`. These lines are `front`. Without such an end, the first line is text.
- **Raw blocks:** a line that starts, after up to 3 spaces, with `<!--`, `<pre`, `<script`, `<style` or `<textarea` opens a block that ends with the line that holds `-->` or the matching end tag, the same line included. These lines are `raw`, and no fence is read in them.
- **Opener:** after `>` marks and one or more list markers are taken off, the line starts with 3 or more backticks or tildes at any indentation. What follows a backtick opener holds no backtick; a line such as ` ```js``` ` is code in a line and opens nothing.
- **Closer:** the same character, at least as many of them, and only white space after them, at any indentation. So a four-backtick fence keeps a three-backtick one inside.
- A fence that was opened in a quote also closes, as `closed: true`, at the first line without a `>` mark.
- **List:** `doubtful` needs to know whether the opener is in a list. A line that starts with a list marker (`-`, `*`, `+`, or 1 to 9 digits with `.` or `)`, then a space) starts a list. A line with text at column 0 that is no list marker ends it. A tab counts as 4 columns.
- `proseLines` is rewritten on top of `readMarkdown`: it gives the trimmed, non-empty lines of kinds `text`, `raw` and `front`. Its tests, and those of `llms-txt-structure`, do not change.

**`linksOf`** reads `text` lines only:

- Code in a line is blanked with as many spaces first, also between runs of two or more backticks. The runs of a line are read once, and each is paired with the next one of equal length.
- `inline`: `[text](address)`, by the reading that `markdownLinks` has today. `markdownLinks` becomes the addresses of the `inline` ones, without repeats, and its tests do not change.
- `reference`: a definition `[name]: address` at the start of a line after up to 3 spaces. A footnote (`[^1]:`) is none.
- `bare`: `<https://...>`, and an `http(s)://` address in the text up to white space or one of `<>()[]"'`, without `.,;:!?` at its end. An address that is part of an `inline`, `reference` or `html` link is not given again.
- `html`: the `href` of an `<a` tag that opens and ends on the line.

**`plainText`** gives, line by line: the text of `inline` links and the alternative text of images in place of the markup; `code` lines as written; nothing for `front` lines, fence lines, comments and link definitions; HTML and component tags removed, and at the end the quoted values of their `title`, `label`, `name`, `alt` and `description` attributes, because a page shows the label of `<Tab title="Python">` as text.

**`markdownCopy`** looks in this order and takes the first that is a copy: `markdownAt(ctx, page.response.finalUrl)`, `negotiated(ctx, page.response.finalUrl)`, then `markdownFrom` of `announcedMarkdown(page)` when it is on the site's origin.

- An answer is no copy when its `kind` is null, or when it is a "not found" text: under 2,000 characters, with a first heading that starts with `404` or `error 404`, or ends in `not found`, in any letter case.
- An answer is also no copy when its body equals the body that the site gives for `MISSING_PATH` with `.md` added. That is one request for the run. When it is rejected or answers anything but 200, this test is left out.
- An address that could not be read is remembered. When no later one has a copy, its reason is thrown. When each was answered and none is a copy, the result is `null`.
- The promise is kept in a `WeakMap` with the `Page` object as its key. The engine gives all checks of a page the same object and then drops it, so each copy is parsed once and is not held for the run. The fetcher already answers repeated requests from what it kept.

**`copyCheck`** makes a page check. `run` gives `skip` with `<url> has no markdown version` when `markdownCopy` is `null`: whether there should be one is the business of `markdown-urls` and `markdown-negotiation`. Its `judgeUnread` judges a listed page that is itself a markdown file: the final URL is on the site's origin, the response is not truncated and `markdownKind` is not null. For any other response it returns `null`.

- [ ] **Step 1: Write failing tests.**
  - `markdown.test.ts`: each case of the first Review Focus item; ` ```js``` ` alone on a line; `~~~` inside backticks; a fence in `1.` and in a nested list; a fence at 4 spaces outside a list (`doubtful`); a quote that ends an open fence; front matter that never ends; a comment that holds a fence; `linksOf` for each form with its `start`; a link in double-backtick code; `plainText` for a link, an image, a `<Tab title="Python">` and a code block. A line of 100,000 of each of `` ` ``, `[`, `<a `, `>`, and 100,000 lines of `- `, are read in under 2 seconds.
  - `markdown-copy.test.ts`: a copy from each of the three places; the order; a 503 at the first address beside a good one, and with no good one (throws); an HTML shell, a JSON body and a markdown "Page not found" for every address (`null`); two checks on one page parse once; `judgeUnread` for a markdown file, a PDF and another origin.
  - `link-header.test.ts`: `<a,b>; rel="x y"; title="p, q; r"`, `<a>; REL=next`, two `rel`, no `rel`, an unclosed `<` and an unclosed quote, 100,000 commas in under 2 seconds.
  - `links.test.ts`: the cases of the two moved functions, through their new names.
  - `check.test.ts`: `isEarly` at 5,000 and 5,001 of 10,000, and at 10,000 of 100,000.
- [ ] **Step 2: Run `npx vitest run test/own`.** Expected: the new tests fail.
- [ ] **Step 3: Implement,** and move the named functions without a change in what their rules answer.
- [ ] **Step 4: Run `npm run typecheck && npx vitest run`.** Expected: pass, with no existing test changed except imports.
- [ ] **Step 5: `npm run build`, then commit** `feat: read the markdown version of a page once for all checks`.

---

### Task 2: What a markdown page holds

**Files:**
- Create: `src/rules/markdown-size.ts`, `markdown-code-fences.ts`, `markdown-links-portable.ts`, `markdown-complete.ts`, `llms-txt-pointer-markdown.ts`, `llms-txt-pointer-html.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `copyCheck`, `linksOf`, `isEarly`, `evenly`, `readLinkHeader` (Task 1); `readLlmsTxt` (`src/rules/llms-txt.ts`); `sameHostname` (`src/own/access.ts`); `pageText`, `lengthOf`, `isHidden`, `isHtml`.
- Produces: nothing for later tasks.

All judge a page. All but `llms-txt-pointer-html` are made with `copyCheck`, so each also skips a page without a markdown version.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `markdown-size` | The markdown fits in one read | 50,000 characters or fewer | Up to 100,000 | More than 100,000 | |
| `markdown-code-fences` | Each fence is closed | No fence is open at the end; the message gives the number of fences | The only open one is `doubtful` | Another one is open; the message gives its line | |
| `markdown-links-portable` | Links that work away from the page | Every judged link has a full address, and no tested one is broken. Or there is no link to judge | Any other finding below | 10% or more of the judged links are path-relative. Or 2 or more tested links, and at least half of them, are broken | |
| `markdown-complete` | The whole page, or a way to the rest | No sign that a part is missing. Or the next part is linked early with a full address, and it is markdown with other content | A sign without a link to the next part. Or the link works but is late, relative or only in the `Link` header. Or it answers something that is not the next part in markdown | The link to the next part answers 404 or 410, or 200 with an empty body | |
| `llms-txt-pointer-markdown` | A pointer to `llms.txt` near the start | A pointer that `isEarly` | A later pointer, one that is only in fenced code, or the bare name `llms.txt` | None | The site has no `llms.txt` |
| `llms-txt-pointer-html` | The same on the HTML page | The same, in what the page shows | A later pointer, or the bare name. Or it is only where a reader of the page does not see it | None | The site has no `llms.txt` |

- **`markdown-size`** counts code points of the text as served, as `llms-txt-size` does.
- **`markdown-links-portable`, kinds of link.** Each address of `linksOf` is judged once.
  - Not judged: an address that starts with `#`; one with a scheme other than `http(s)`; one that is empty or holds `{`, `}`, `$`, `<` or `>`, which is a placeholder; one with `@` and no `/`.
  - Full: it starts with `http://` or `https://`.
  - Root-relative: it starts with `/`, `//` included. Any of them gives `warn`.
  - Path-relative: it starts with `./` or `../`, or holds a `/`, or its path ends in `.md`, `.mdx`, `.html` or `.htm`. At 10% or more of all judged links it gives `fail`, below that `warn`. The comparison is in whole numbers.
  - Any other, such as `url` in a sentence about markdown, gives `warn` and never `fail`.
- **`markdown-links-portable`, tested links.** At most 5 links of each page, taken with `evenly` from the full, root-relative and path-relative ones on the site's origin, resolved against the URL of the copy and without their fragment.
  - An address that ends in `.md` or `.mdx` is fetched plainly. It is broken when it answers 404 or 410, or 200 with `isHtml` at a final URL that still ends in `.md` or `.mdx`. When it is redirected to an HTML page elsewhere, that gives `warn`.
  - Any other address is asked with `body: false`, and is broken at 404 or 410.
  - A rejected request, 429 or 5xx is not judged and is in no number. This check never throws for a link, because the form of the links is known without it. The message says how many could not be read.
  - Links to other hosts are not requested.
- **`markdown-complete`, the next part.** A link of `linksOf` or a `Link` header with `rel=next`, whose target is the same document and points further. Same document: `sameHostname`, and the same path after the page's or the copy's path and the target's lose a trailing `/`, `/index`, `.md`, `.mdx`, `.html`, `.htm` and `/page/<number>`. Further: the query's `page` or `p`, or the number after `/page/`, is above that of the copy's own URL (1 when it has none); or `offset`, `start` or `skip` is above its own (0 when it has none); or `cursor`, `after`, `page_token` or `pageToken` has a value that differs from its own. The first such link in the text counts, and the header only when the text has none. A `rel=next` to another document is the next page of a series, not a missing part.
- **`markdown-complete`, other signs.** A `text` line that, after `>`, `#`, `*`, `_`, `|`, `-` and white space, and at most one word with a colon, starts with `Page <a> of <n>`, `Showing <a> of <n>`, `Showing the first <a> of <n>`, `Showing <x>-<a> of <n>` or `Showing <x> to <a> of <n>` (`Displaying` as well, with `results`, `items` or `entries` allowed after it, in any letter case, `,` allowed in numbers), where `a` is below `n`. "Step 2 of 5" is a sequence and no sign. Such a sign without a link never fails, because the phrase may be about something else.
- The next part is fetched plainly when its path ends in `.md` or `.mdx`, otherwise with `accept: 'text/markdown'`. HTML, a body equal to the first part, a status of 400 or above other than 404 and 410, or something that is no markdown gives `warn`. A 429, a 5xx or a rejection throws.
- **A pointer** is a link whose last path segment is `llms.txt`, in any folder and on any host, or the text `/llms.txt` where no letter, digit, `-` or `_` follows. The bare name is `llms.txt` without a `/` in front, outside such a link. `before` is the number of characters before the first pointer, and `all` those of the whole text.
- Both pointer checks ask for `llms.txt` first, one request that the run shares, and skip without one: there is nothing to point to, and `llms-txt` judges that.
- **`llms-txt-pointer-html`** reads `pageText` without hidden elements (`isHidden`) and the visible `<a href>` elements, in menus too. A class that moves text off the screen, such as `sr-only`, hides nothing here. `before` for a link is `lengthOf(pageText(...))` with `ends` at it. "Where a reader does not see it" is any other `/llms.txt` in the served HTML or in the `Link` header of the page: a `<link>`, a comment, a hidden element or a script. A converter drops these, but an agent that reads the HTML can find them.

Catalog text (append to the description):
  - `markdown-size`: `Up to 50,000 characters pass, and more than 100,000 fail.`
  - `markdown-links-portable`: `Rollcall's own check warns about addresses that start at the site's root, and fails when 10% or more depend on the folder of the page. It opens up to 5 links of each page on the same site, and fails when at least 2 and half or more of them are broken.`
  - `markdown-complete`: `Clearly means a full address within the first 5,000 characters or the first 10% of the text. Any other link that works gives a warning, and so does a count such as "Page 1 of 5" without a link.`
  - `llms-txt-pointer-markdown`: `Near the start means within the first 5,000 characters or the first 10% of the text. A later mention gives a warning. A site without an llms.txt is not judged.`
  - `llms-txt-pointer-html`: the same three sentences, then: `A mention that only the source of the page shows, such as in a comment, also gives a warning.`

- [ ] **Step 1: Write failing tests:** one case per filled cell, and each threshold at its value and one above. All `copyCheck` rules: a page without markdown skips, and a listed `.md` file is judged. Fences: ` ```markdown ` around ` ```js ` with the same number of backticks fails with the line of the last fence. Links: 1 of 10 path-relative fails and 1 of 11 warns; `[text](url)` in prose alone warns; `vscode:x`, `#a` and `{{ base }}/a` are not judged; an HTML shell at `/b.md` is broken; one broken of 5 warns; 2 of 4 fails; all rejected keeps the verdict on the form; at most 5 requests. Completeness: `?page=2` on the page itself, on the `.md` address, and on another document (no sign); a page at `?page=2` that links back to `?page=1` passes; `rel=next` to another page passes. Pointers: a sentence about `llms.txt` without a path warns; `/llms.txtx` is none; a link in the footer of a long page warns; a comment in the HTML warns.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement and register the six checks,** with the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check the markdown pages and their pointers natively`.

---

### Task 3: Parity, bulk data and tabs

**Files:**
- Create: `src/own/panels.ts`, `src/rules/markdown-parity.ts`, `bulk-data-kept-out.ts`, `tabbed-content-size.ts`, `tabbed-content-headings.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: `test/own/panels.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `markdownCopy`, `plainText` (Task 1); `elements`, `pageText`, `visibleText`, `lengthOf`, `roleOf`, `isHidden`, `tagOf`, `pageHtml`; `textOf` (`src/own/labels.ts`).
- Produces:

```ts
// src/own/panels.ts
export interface Panel { label: string; element: HTMLElement }          // '' when no label is found
export interface PanelGroup { kind: 'tabs' | 'accordion'; panels: Panel[] }
export function panelGroups(root: HTMLElement): PanelGroup[];           // outermost groups only, in document order
```

**`panelGroups`:**

- The walk leaves out `<nav>`, `<header>`, `<footer>` and `<aside>`, where the same markup makes menus. It does not go into a panel it has found, so groups inside a panel are not given.
- It keeps panels with `hidden` or `aria-hidden`: every panel but the open one has it.
- **Tab panels:** an element with the role `tabpanel`, or with the class `tabbed-block` (MkDocs Material) or `sd-tab-content` (sphinx-design). Panels that the tabs of one `role="tablist"` name with `aria-controls`, or that name such a tab with `aria-labelledby`, are one group. The others are grouped by their parent element. One panel is a group, since some sites send only the open one.
- **Label,** the first that is found: the tab linked by `aria-controls` or `aria-labelledby`; for `tabbed-block`, the child of the same index of the `tabbed-labels` element beside its parent; for `sd-tab-content`, the nearest `<label>` before it under the same parent; the tab of the same index in the last tab list before the group, when it has as many tabs as the group has panels.
- **Accordion:** 2 or more `<details>` elements with one parent. The label is the text of the `<summary>`.
- All ids are read into one map, and each lookup is one step.

All judge a page.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `markdown-parity` | The HTML's text is in the markdown | 10% or less of the text is missing | Up to 50% | More than 50% | No markdown version, or fewer than 100 units of text in the HTML's content |
| `bulk-data-kept-out` | Data does not fill a large page | The page has 50,000 characters of text or fewer. Or data makes up half of it or less | Data makes up more than half, and the page has up to 100,000 characters | Data makes up more than half, and the page has more than 100,000 | |
| `tabbed-content-size` | All panels written out fit in one read | The panels hold 50,000 characters or fewer together | Up to 100,000 | More than 100,000 | No tabs or accordions |
| `tabbed-content-headings` | A heading names its variant | 25% or less of the panel headings are generic | Up to 50%. Or more, but only one heading text repeats | More than 50%, and 2 or more different heading texts repeat | No group of 2 or more tabs with a heading in at least 2 panels |

- **`markdown-parity`, the content of the HTML:** the only visible `<main>` or `role="main"`, or else the only visible `<article>`, or else the body. Left out: hidden elements; `<nav>`, `<header>`, `<footer>`, `<aside>`, `<form>`, `<button>`, `<select>`, `<svg>`; elements with `data-markdown-ignore`; and elements with a class word that holds `breadcrumb`, `pagination`, `table-of-contents`, `feedback` or `sr-only`, or is `toc`.
- **`markdown-parity`, the comparison.** Both texts are put in Unicode form NFKC and lower case, and cut into units. A unit is one character of the scripts Han, Hiragana, Katakana, Thai, Lao, Khmer or Myanmar, or else a run of letters and digits. All else, such as punctuation and white space, only separates units. The runs of 4 units in a row of `plainText(copy.markdown)` go in a set. A unit of the HTML is found when one of the up to 4 runs that hold it is in the set. The share of units that are not found is the verdict. This is linear, it does not care about the order of sections, and markup in a sentence costs nothing.
- Only one direction is judged: markdown may say more than the page. The message gives the share and quotes the start of the first stretch of 8 or more missing units.
- The numbers are more lenient than those of the referenced spec, which fails at 20%. A site can render parts, such as an API's parameters, in another form in each version, and that is no missing text.
- **`bulk-data-kept-out`** counts the text of the page as `html-text-size` does, with `lengthOf(pageText(root))`, and needs no markdown. Data is:
  - a `<table>` with 50 or more data rows, of which 80% or more have the same number of cells. A data row has a `<td>`. A table in or around a `<pre>`, or whose class holds `highlight`, `code` or `hljs`, is a numbered code listing and no data;
  - a `<pre>` with 2,000 or more characters whose text parses as a JSON object or list, or starts with `{` or `[` and has at least 10 quoted keys and one for each 150 characters;
  - a run of 2,000 or more characters of the base64 alphabet, with nothing else between, that holds an upper-case letter, a lower-case letter and a digit.
  - Only the outermost of nested ones counts, so no character counts twice. The message names the largest one and its share.
- **`tabbed-content-size`** adds up `lengthOf(visibleText(panel))` over all panels.
- **`tabbed-content-headings`** judges groups of kind `tabs`. A heading is an `<h1>` to `<h6>` or `role="heading"` in a panel and not under `<aside>`. It is generic when the same text, in lower case and with white space as one space, is in 2 or more panels of its group and does not hold the label of its panel. The share is taken over all groups of the page. The message names the text that repeats most and the number of panels.

Catalog text:
  - `markdown-parity`: `Rollcall's own check compares the words of both. Up to 10% of the page's text may be missing from the markdown, and more than 50% fails. Text that only the markdown has is not judged, and neither is a page with fewer than 100 words of content.`
  - `bulk-data-kept-out`: `Rollcall's own check counts tables of 50 or more even rows, and JSON or encoded data of 2,000 or more characters. When these are over half of the text, a page of more than 50,000 characters gives a warning and one of more than 100,000 fails.`
  - `tabbed-content-size`: `Up to 50,000 characters in all panels together pass, and more than 100,000 fail.`
  - `tabbed-content-headings`: `Rollcall's own check looks for headings that repeat in several tabs without the name of the tab. Up to 25% of the headings may do so. More than 50% fail when at least two different headings repeat.`

- [ ] **Step 1: Write failing tests.** `panels.test.ts`: the markup of Docusaurus (`hidden` panels beside a `tablist`), Mintlify (`aria-controls`), MkDocs Material, sphinx-design and `<details>`; two groups on one page; a group in a panel; a `<details>` menu in `<nav>`; one hidden panel; 50,000 panels in under 2 seconds. Each rule: one case per filled cell, and each threshold at its value and one above. Parity: the third Review Focus item, in English and in Japanese; sections in another order pass; half of the sections gone, at 50% and just above; a page that is a script's shell skips; markdown with only a title fails. Bulk: a code listing of 200 numbered rows is no data; 49 and 50 rows; nested tables count once. Headings: `Install` in two tabs alone warns; `Install (Python)` and `Install (Go)` pass; a tab without a label.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helper and the four checks, register them, edit the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check markdown parity, bulk data and tabs natively`.

---

### Task 4: llms.txt against the site

**Files:**
- Create: `src/own/sitemaps.ts`, `src/rules/llms-txt-links-markdown.ts`, `llms-txt-coverage.ts`
- Modify: `src/own/pages.ts`, `src/rules/sitemap.ts` (its helpers move), `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: `test/own/sitemaps.test.ts`, `test/own/pages.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `readLlmsTxt`; `markdownLinks`, `markdownFrom`, `negotiated`, `markdownAt` (`src/own/markdown.ts`); `webAddresses`, `evenly` (Task 1); `sameHostname`.
- Produces:

```ts
// src/own/sitemaps.ts, moved from src/rules/sitemap.ts
export async function namedByRobots(ctx: SiteContext): Promise<string[]>;    // at most 50
export function listsUrls(body: string): boolean;

// src/own/pages.ts: `locations`, exported under this name and for several roots
export async function sitemapPages(roots: string[], fetcher: Getter): Promise<string[]>;
```

- `src/rules/sitemap.ts` keeps its own handling of a `robots.txt` that cannot be read. `llms-txt-coverage` lets that throw.
- `sitemapPages` follows today's limits: 2 levels, and 50 child sitemaps for all roots together. Its errors do not change, and `selectPages` calls it with one root. The rule `sitemap` answers as before.

Both judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `llms-txt-links-markdown` | Entries lead to markdown | 90% or more of the judged links give markdown | Fewer do, but it is no `fail` | Fewer than 50% do, and no tested HTML page has a markdown version | No `llms.txt`, no link on the site in it, or none that leads to markdown or HTML |
| `llms-txt-coverage` | Sitemap pages are in `llms.txt` | 95% or more of the counted pages are there | Fewer are, but it is no `fail` | Fewer than 50% are, 10 or more are missing, and every linked `llms.txt` file was read | No `llms.txt`, no sitemap, or no page of the sitemap to count |

- **`llms-txt-links-markdown`** tests at most 50 links on the site's origin, taken with `evenly`. A path that ends in `.md`, `.mdx` or `.txt` is asked plainly, since some servers answer such an address with 404 when the `Accept` header is there. Any other is asked with `negotiated`, as an agent that opens an entry can say that it takes markdown.
  - Markdown: `markdownKind` is not null. HTML: status 200 and `isHtml`. Anything else, such as a PDF, an OpenAPI file or an error status, is not judged: the first two have no markdown version, and `llms-txt-links-resolve` judges the last.
  - A 429, a 5xx or a rejection leaves the link out. When no link was judged and one was left out so, the check throws the first reason.
  - Only when fewer than 50% give markdown: up to 10 of the HTML pages, taken with `evenly`, are tried one after another with `markdownAt`, and the first that has a version ends the search with `warn`. When none has one and a try threw, that reason is thrown.
- **`llms-txt-coverage`, the pages of the site:** the sitemaps that `robots.txt` names, or else `/sitemap.xml`. Those that answer 200 and pass `listsUrls` are read with `sitemapPages`. Without one the check skips, and the rule `sitemap` judges that. A `.gz` sitemap or a limit of `sitemapPages` throws.
- **Key of an address:** its path in lower case, percent-decoded where that works, without a trailing `/`, `/index`, or the extension `.md`, `.mdx`, `.html`, `.htm` or `.html.md`. Each segment is then dropped that is a language (`/^[a-z]{2}([-_][a-z]{2,4}){0,2}$/`) and is the first or the second one, or that is a version (`/^v?\d+(\.(\d+|x))*$/`, `latest`, `stable`, `next`, `current`). So every translation and version of a page has one key, and one of them in `llms.txt` covers all. A two-letter segment that is no language only makes the check more lenient.
- **Counted pages:** the keys of the sitemap's pages on the site's hostname by `sameHostname`, without repeats, and without the home page. Pages with one of these segments are left out, since they are no documentation: `blog`, `news`, `press`, `about`, `about-us`, `company`, `team`, `careers`, `jobs`, `contact`, `pricing`, `legal`, `privacy`, `terms`, `cookies`, `login`, `signin`, `sign-in`, `signup`, `sign-up`, `register`, `account`, `cart`, `checkout`, `search`, `tag`, `tags`, `category`, `categories`, `author`, `authors`, `archive`, `page`, `changelog`, `release-notes`, `releases`, `404`, `500`.
- **Covered:** a link of `llms.txt`, on the site's hostname, has the same key. Files it links on the site's origin whose name is `llms.txt` or `llms-<anything>.txt` are read too, and those that they link, up to 20 files in all. When one could not be read, or there are more, the result is never `fail`, and the message says so. An `llms.txt` with no link on the site's hostname gives `warn`.
- The message gives covered and counted pages and up to 5 missing addresses.
- The referenced spec fails below 80%. It also says that many sites leave pages out on purpose, so the range from 50% to 95% is a warning here.

Catalog text:
  - `llms-txt-links-markdown`: `Rollcall's own check opens up to 50 of the links on the site. When 90% or more give markdown, it passes. It fails when fewer than half do and the HTML pages behind the others have no markdown version either.`
  - `llms-txt-coverage`: `Translations and versions of a page count as one, and pages such as blog posts, pricing and legal texts do not count. Files named llms.txt that the first one links are read as well. 95% passes. Less than 50% fails when at least 10 pages are missing.`

- [ ] **Step 1: Write failing tests:** one case per filled cell, and each threshold on both sides. Links: 9 of 10 passes and 8 of 9 warns; a PDF and a 404 are in no number; an HTML shell at each address, also at `/a.md`, fails; at most 50 links and 10 tries; a 503 on one link. Coverage: the fourth Review Focus item; with one on-site link that is not in the sitemap, 9 missing pages of 9 warn and 10 of 10 fail; no on-site link at all warns; a two-level `llms.txt`; a 21st file; a nested file that answers 503; `/docs/a/`, `/docs/a.md` and `/docs/a/index.html` are one key; `%E3%81%82` and a broken escape; a sitemap of 50,000 pages in under 2 seconds. `sitemapPages`: two roots, one child named by both.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helpers and the two checks, register them, edit the catalog text and `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass, and the tests of `sitemap` and `pages` keep their results.
- [ ] **Step 5: `npm run build`, then commit** `feat: check llms.txt against the pages of the site natively`.

---

### Task 5: Developer documentation

**Files:**
- Create: `src/own/developer.ts`, `src/rules/developer-docs-linked.ts`, `docs-pages-structured.ts`, `sdk-or-cli.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: `test/own/developer.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `homePage`, `elements`, `pageText`, `visibleText`, `lengthOf`, `runs`, `isHidden`, `roleOf`; `textOf` (`src/own/labels.ts`); `readJsonLd` (`src/own/json-ld.ts`); `sameHostname`; `readLlmsTxt`.
- Produces:

```ts
// src/own/developer.ts
export function docsAddress(url: URL): boolean;
export function docsPlatform(root: HTMLElement): string | null;           // the generator, when it only builds documentation
export interface DocsLink { url: URL; text: string; hidden: boolean }     // hidden: under an element that isHidden names
export function docsLinks(root: HTMLElement, base: URL): DocsLink[];
export function docsPage(page: Page): string | null;                      // why the page is developer documentation, or null
export async function docsSign(ctx: SiteContext): Promise<string | null>; // the address of a page of the site that docsPage names
```

- **`docsAddress`:** a path segment, or a label of the hostname before its last two, is `docs`, `doc`, `documentation`, `developer`, `developers`, `dev-docs`, `api-docs`, `apidocs`, `api-reference`, `reference`, `sdk` or `sdks`. A path that ends in `.pdf`, `.doc`, `.docx` or `.zip` is none, because `/docs/` is also a common folder for downloads.
- **`docsPlatform`:** `<meta name="generator">` starts, in any letter case, with `docusaurus`, `mkdocs`, `sphinx`, `mintlify`, `gitbook`, `vitepress`, `vuepress`, `starlight`, `antora`, `docfx` or `readme`.
- **`docsLinks`:** each `<a href>` with an `http(s)` target other than the page itself, where `docsAddress` holds for the target, or the text has 40 characters or fewer and names documentation. The text does so when one of its words is `docs`, `documentation`, `developer`, `developers`, `api`, `apis`, `dokumentation`, `entwickler`, `documentación`, `desarrolladores`, `documentação`, `desenvolvedores`, `documentazione`, `sviluppatori`, `documentatie`, `ontwikkelaars`, `développeurs`, `документация` or `разработчикам`, or when it holds `ドキュメント`, `開発者`, `文档`, `文檔`, `开发者`, `開發者`, `문서` or `개발자`. The limit keeps the title of a post from counting.
- **`docsPage`:** one of `docsAddress` of the final URL and `docsPlatform`, and in addition a second sign: the other one of the two, a visible `<pre>` with text outside `<nav>`, or a JSON-LD entity of type `TechArticle` or `APIReference`. A page with a path segment `blog`, `news` or `posts` is none. One sign alone never decides.
- **`docsSign`:** the first 3 pages of `ctx.pages` for which `docsAddress` holds, then `/docs` and `/developers`. Each is fetched plainly. It counts when it answers 200 with HTML on the site's hostname, its body is not that of the home page, and `docsPage` names it. The search ends at the first. When none counts and one could not be read, its reason is thrown.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `developer-docs-linked` | site | A way from the home page to the docs | The home page is documentation itself. Or a visible link by `docsLinks` leads to a page that is there | Only hidden links do. Or `docsSign` finds documentation, and the HTML of the home page has no link at all but a script that runs | `docsSign` finds documentation, and no link leads there; the message names the page | No link, and `docsSign` finds none. Or the home page redirects to another hostname |
| `docs-pages-structured` | page | Text, headings, named code | The page has text and a heading, and half or more of its code blocks name a language, or it has none | Fewer code blocks do. Or the page has under 200 characters of text and a script that runs. Or it has no heading and fewer than 2,000 characters | The page has fewer than 20 characters of text and a script that runs. Or it has 2,000 or more characters and no heading | `docsPage` gives `null` |
| `sdk-or-cli` | site | How to install an SDK or a CLI | An install command or a link to a package on a page that counts; the message quotes it and names the page | Neither is found, but a link or a heading of such a page names an SDK or a CLI, or the home page has a visible link by `docsLinks` and `docsSign` finds nothing | Neither is found or named, and `docsSign` finds developer documentation | None of these. Or the home page redirects to another hostname |

- **`developer-docs-linked`:** the home page is documentation when `docsPlatform` names it, or `docsAddress` holds for its hostname. Otherwise up to 3 visible links are asked for their status (`body: false`), also on another host, since the documentation is often on a subdomain. A link that answers 404 or 410 does not count. Any other answer counts, and so does no answer: the link is there and can be seen. When all that were asked are broken, the site has no working link, and `docsSign` decides between `fail` and `skip`.
- The names of an SDK or a CLI are the words `sdk`, `sdks`, `cli` and `command line`, in any letter case.
- **No fail without documentation:** the rule asks for the way to documentation, not for documentation. Whether a site should have any cannot be seen from outside.
- **`docs-pages-structured`:** text is `pageText` without hidden elements. A heading is a visible `<h1>` to `<h6>` or `role="heading"`. The limits of 20 and 200 characters are those of `server-rendered-content`.
  - A code block is a visible `<pre>` with 2 or more lines or 40 or more characters.
  - It names its language when the `<pre>`, an element in it, or one of the elements that hold it has a class word that starts with `language-`, `lang-`, `highlight-` or `brush:`; or a `language`, `data-language`, `data-lang` or `data-code-lang` attribute with a value; or, on the `<pre>`, on a `<code>` in it or on their parent, the class `hljs` or `sourceCode` with a second class word. `text`, `plaintext` and `none` count as names, since they are an answer. The language is carried down in one walk of the page.
  - Missing languages never fail. Output and shell sessions often have none, and some highlighters drop the name.
- **`sdk-or-cli`, the pages that count,** each read once: the home page; `llms.txt`; up to 5 on-site targets of links on the home page, first those whose text or last path segment has the word `sdk`, `sdks`, `cli`, `install`, `installation`, `quickstart`, `libraries` or `download`, then those of `docsLinks`; the first 20 pages of `ctx.pages` for which `docsAddress` holds. A command on any other page is not counted, because an article can explain how to install somebody else's package. The search ends at the first find. A page that answers other than 200, or that is over 5 MB, is passed over. When nothing is found and a page could not be read, its reason is thrown.
- A link alone never fails `sdk-or-cli`: "Documentation" can be the manual of a household product, and documentation on another host is not read.
- **Install command,** searched in the text of the page with tags taken out and no space put in their place, because highlighters split a command into elements. In `llms.txt` it is searched as served. A command name at the start of a word, one space or more, then the package: `npm` with `install`, `i`, `add` or `create`; `pnpm add`, `yarn add`, `bun add`; `npx`; `pip install`, `pip3 install`, `pipx install`, `uv add`, `uv tool install`, `poetry add`; `gem install`, `bundle add`; `composer require`; `cargo add`, `cargo install`; `go get`, `go install`; `dotnet add package`, `dotnet tool install`, `Install-Package`; `brew install`, `apt install`, `apt-get install`, `winget install`, `choco install`, `scoop install`; `docker pull`, `docker run`. The package starts with a letter, a digit, `@`, `-`, `"` or `'`. Also `curl` or `wget` with an `http(s)` address and `| sh` or `| bash` within 200 characters on one line.
- **Link to a package:** the `href` leads to `npmjs.com/package/`, `jsr.io/@`, `pypi.org/project/`, `rubygems.org/gems/`, `packagist.org/packages/`, `crates.io/crates/`, `pkg.go.dev/`, `nuget.org/packages/`, `central.sonatype.com/artifact/`, `mvnrepository.com/artifact/`, `hub.docker.com/r/` or `formulae.brew.sh/`, with or without `www.`, and more path after it.

Catalog text:
  - `developer-docs-linked`: `Rollcall's own check fails only when it finds developer documentation among the pages of the run, at /docs or at /developers. A site that shows no sign of any is not judged.`
  - `docs-pages-structured`: `Rollcall's own check judges a page as developer documentation when two signs agree, such as its address and a code block. It fails a page whose text a script must add, and one with 2,000 or more characters and no heading. It warns when fewer than half of the code blocks name a language.`
  - `sdk-or-cli`: `Rollcall's own check looks for an install command or a link to a package registry on the home page, in llms.txt and on documentation pages. It fails only when it finds developer documentation on the site, and otherwise warns or does not judge.`

- [ ] **Step 1: Write failing tests.** `developer.test.ts`: each sign; `/docs/terms.pdf`; `docs.a.test` as a host; a blog post titled "How developers use our new API every day of the week"; a `/docs/` page without code or generator is not documentation; a post under `/blog/` with a generator and code; `ドキュメント`. Each rule: one case per filled cell, and each threshold at its value and one below. The last Review Focus item for all three rules. A site that answers 200 with one shell for every address: `developer-docs-linked` and `sdk-or-cli` skip. Docs linked: a first link that is 404 and a second that works; a rejected link passes; `/docs` with a 503 and no other sign throws. Structured: the code markup of Docusaurus, Mintlify (`language="bash"`), MkDocs, Sphinx (`highlight-python`) and `<pre><code class="hljs python">`; one shell line without a language is not asked. SDK: `<span>npm</span> <span>install</span> <span>@a/b</span>`; "you can npm install" at the end of a sentence is none; a command only in a blog post does not pass; at most 5 linked pages. Hostile bodies of 1 MB of `<`, of `npm ` and of `curl http://a ` are read in under 2 seconds.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helper and the three checks, register them, edit the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check developer documentation and SDKs natively`.

---

### Task 6: Link headers and Agent Skills

**Files:**
- Create: `src/rules/link-headers.ts`, `agent-skills-index.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `readLinkHeader` (Task 1); `readFile`, `readJson`, `notTextFile`, `requireAnswer`, `isObject`.
- Produces: nothing for later tasks.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `link-headers` | page | A `Link` header for agents | One link is for agents; the message names its relation and target | A `Link` header that holds no link that can be read. Or a relation that is in neither list below | No `Link` header. Or only links that load or order pages | |
| `agent-skills-index` | site | A list of skills | `/.well-known/agent-skills/index.json` lists 1 or more skills, each is complete, and no tested one is broken | The list has a fault named below. Or only the older address `/.well-known/skills/index.json` has one | Neither address answers 200 with a JSON object that has a `skills` list, or with a JSON list of skills | |

- **For agents,** any of these: a relation `api-catalog`, `service-desc`, `service-doc`, `service-meta`, `status`, `describedby`, `llms-txt`, `sitemap`, `search` or `https://api.w.org/`. Or, unless the relation loads a file, a `type` or a target that is made for programs: a type with `json`, `xml`, `yaml`, `markdown` or `linkset` in it, or `text/plain`; a target whose path ends in `.json`, `.yaml`, `.yml`, `.xml`, `.md` or `.txt`, or starts with `/.well-known/`.
- **Load a file:** `preload`, `modulepreload`, `prefetch`, `prerender`, `preconnect`, `dns-prefetch`, `stylesheet`, `icon`. **Order pages:** `canonical`, `shortlink`, `next`, `prev`, `first`, `last`, `alternate`, `amphtml`. A `<link>` element does not count: the rule is about the header.
- `link-headers` reads the headers of the final response of the page. It sends no request, and does not test the targets, which have rules of their own.
- **`agent-skills-index`, a complete skill** is an object with a `name` of 1 to 64 characters that matches `/^[a-z0-9]+(-[a-z0-9]+)*$/`, a `description` with text, and either a `url`, a `type` of `skill-md` or `archive` and a `digest` of `sha256:` with 64 hex digits (version 0.2.0 of the draft), or a `files` list with a string (version 0.1.0).
- **Faults that warn:** an empty list; a skill that is not complete, with its number and the first field that is wrong; `url` entries without a `$schema`; a JSON list in place of the object; a tested skill that answers 404 or 410. An unknown `$schema` is no fault, since the draft moves on.
- Up to 3 skills, the first ones with a `url`, are asked for their status with `body: false`, resolved against the final URL of the index, also on another host. A rejection, 429 or 5xx of these is passed over. The digest is not compared: that needs the whole file.
- The older address is asked only when the first has no list. When the first needs `requireAnswer` and the second has no list, the check throws.
- An absent index is a `fail`: the rule states that the file is there, and `exclude` is how an owner says that the site has no skills.
- A JSON body without `skills` that a site gives for every address is a `fail`, as is an HTML shell.

Catalog text:
  - `link-headers`: `A header that only loads files or orders pages, such as preload or canonical, does not count.`
  - `agent-skills-index`: `Rollcall's own check warns when an entry lacks a part that the draft asks for, when a skill is not found at its address, and when the index is only at the older address /.well-known/skills/index.json.`

- [ ] **Step 1: Write failing tests.** Each rule: one case per filled cell. Headers: the WordPress header (`rel="https://api.w.org/"`), `alternate` with `text/markdown` and with `text/html`, `preload` of a `.json` file (fails), two `Link` headers. Skills: both versions of the draft; each fault; a shell and one JSON body for every address; a skill on a CDN; a first address with 503 beside a good and beside a missing older one.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the two checks, register them, edit the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check link headers and the skills index natively`.

---

### Task 7: Documentation and full verification

**Files:**
- Modify: `README.md`, `test/catalog.test.ts`, `docs/catalog.md` only if it names a rule or a limit that changed, `site/` only where `site/test/facts.test.ts` asks for it

- [ ] **Step 1: Extend the test in `test/catalog.test.ts`** that every rule of the profile `content` with `reach` `local` or `public` is a key of `CHECKS`, so that it covers `docs` too. Expected: it passes.
- [ ] **Step 2: Update `README.md`,** only what a caller sees change:
  - In the table of what leaves the runner, and in the paragraph on keeping a scan local: `rollcall` also asks for the status of a link to developer documentation on the home page and of the files that a skills index names, also on other hosts.
  - "How pages are judged": a page of the list that is a markdown file is not HTML, but the checks of markdown pages judge it. Add a row for them to the table of checks that also judge an answer that is no page.
  - "Requests", new rows in the table of what a check requests: `markdown-links-portable` (some links of each page's markdown, on the site only), `markdown-complete` (the next part of a split page), `llms-txt-links-markdown` (links of `llms.txt` on the site), `llms-txt-coverage` (the sitemaps, and the `llms.txt` files that the first one links), `developer-docs-linked` and `sdk-or-cli` (documentation pages of the site, and the status of a documentation link on another host), `agent-skills-index` (the status of some skills, also on other hosts). Name the checks of markdown pages in the existing row on the markdown version of a page.
  - The preview note stays, because other profiles still have rules without a check. Say that the `content` and `docs` profiles have none left.
- [ ] **Step 3: Run everything:** `npm run typecheck && npm run test:coverage && npm run typecheck:scripts && npm run test:scripts && npm run build && git status --short`. From `site/`: `npm run typecheck && npm test`. Expected: all pass at 100% coverage, and nothing uncommitted under `dist/`.
- [ ] **Step 4: Run it for real.** Start `node scripts/serve-fixture-site.mts &`, then `npx -y node@24 dist/cli.js scan http://localhost:8787/ --scanners rollcall --profile docs --output-dir <scratch folder>/own`. Read `scorecard.md` as the owner of that site would: no rule is under "not checked yet", `link-headers` is under "needs the public site", each `fail` is true of the fixture, and no rule under "Could not be checked" is there because of a fault in a check. Stop the server by its process id.
- [ ] **Step 5: Run it against two public documentation sites,** with `--profile docs` and 5 pages each: `https://agentdocsspec.com/` and `https://docusaurus.io/`. For each `fail`, open the page or file and confirm it by hand. A wrong one is a bug in the check: fix it, with a test, in a commit of its own. When a site cannot be reached from the machine, say so in the report.
- [ ] **Step 6: Commit** `docs: describe the checks of the docs profile`.
