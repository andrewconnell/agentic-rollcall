# Readable Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Put "what do I fix?" at the top of the job summary, grouped into jobs, and add a self-contained `report.html`.

**Architecture:** Every catalog rule names a job. A pure `jobsOf` turns a report's open failures into jobs. Two renderers use it: the existing markdown scorecard, re-ordered with collapsed sections, and a new HTML renderer. Adapters return their extra detail as data, so each renderer writes its own form.

**Tech Stack:** TypeScript run by Node 24, esbuild, Vitest. No new dependency.

**Spec:** [`docs/specs/issue-008-20261229-readable-report-design.md`](../../specs/issue-008-20261229-readable-report-design.md)

## Global Constraints

- Work on the branch `issue-008-readable-report`, in a worktree under `.claude/worktrees/`. The branch already holds the spec and this plan as its first two commits.
- `npm run test:coverage` requires 100% on every measure.
- After any change under `src/` or `catalog/`, run `npm run build` and commit `dist/` in the same commit.
- Verdicts, the tally, the badge, `fail-on` and `schemaVersion: 1` do not change.
- Dots: 🔴 fail, 🟡 warn, 🟢 pass, ⚪ skip, ⚫ error, ☑️ accepted. Severities: 🔴 High, 🟡 Medium, ⚪ Low.
- Job titles are Rollcall's own words. Write no fix instructions (ADR 0002).
- All scanner, URL and accept-file text is untrusted in both renderers.
- `report.html` loads nothing from the network and holds no script.
- Commits: Conventional Commits with the footer `related #8`.
- Markdown lists are numbered `1.` throughout.

## Review Focus

- A run with no failures: the title and "Fix first" must not say "0 jobs". Tasks 4 and 5.
- A run in which every scanner is unavailable: say that nothing was judged, not that nothing fails. Tasks 4 and 5.
- Scanner text that holds `</details>` or `</style><script>`: it must stay text. Tasks 4 and 5.
- One page that fails many rules, which is normal for the home page: one readable row, not one column per rule. Task 5.
- An action run on GitHub Enterprise Server, or a CLI run with no run URL: link to the right server, or give no link. Task 6.

## File Structure

| File | Responsibility |
| --- | --- |
| `catalog/rules.json` | Gains `jobs`, and `job` on each rule |
| `src/catalog.ts`, `src/types.ts` | Validation and types |
| `src/jobs.ts` (new) | `jobsOf`: a report's open failures as jobs. Pure |
| `src/render/detail.ts` (new) | Scanner detail as markdown |
| `src/render/scorecard.ts` | The new order, collapsed sections, the summary and the CLI brief |
| `src/render/html.ts` (new) | `report.html`. Pure |
| `src/render/html-style.ts` (new) | Its stylesheet, as one string |
| `assets/` (new) | The font and its licence |
| `src/run.ts`, `src/main.ts`, `src/cli.ts` | Write the file, set the output, print the brief |

---

### Task 1: Jobs in the catalog

**Files:**

- Modify: `catalog/rules.json`, `src/types.ts`, `src/catalog.ts`, `docs/catalog.md`
- Modify: `test/stubs.ts` (`catalogRule`), and the hand-made catalogs in `test/catalog.test.ts`, `test/consolidate.test.ts` and `test/accept.test.ts`
- Test: `test/catalog.test.ts`

**Interfaces:**

- Produces:

```ts
export interface CatalogJob { id: string; title: string }
// CatalogRule gains: job: string
// Catalog gains:     jobs: CatalogJob[]
```

- [ ] **Step 1: Write the failing tests**

In `test/catalog.test.ts`, let `rule()` give `job: 'files'` and `catalog()` give `jobs: [{ id: 'files', title: 'Publish the files' }]`. Then add:

```ts
it.each([
  ['a missing job', { job: undefined }],
  ['an unknown job', { job: 'other' }],
])('rejects %s on a rule', (_name, overrides) => {
  expect(messageOf(catalog(rule(overrides)))).toContain("rule 'llms-txt': job must be one of jobs");
});

it.each([
  ['no jobs', undefined, 'jobs must be a list'],
  ['a job without a title', [{ id: 'files' }], 'jobs[0]: title must be a non-empty string'],
  ['a malformed job id', [{ id: 'The Files', title: 'x' }], 'jobs[0]: id must be lower-case words joined by hyphens'],
])('rejects %s', (_name, jobs, message) => {
  expect(messageOf({ ...catalog(rule()), jobs })).toContain(message);
});

it('rejects a job id used twice and a job that no rule names', () => {
  const files = { id: 'files', title: 'Publish the files' };
  expect(messageOf({ ...catalog(rule()), jobs: [files, files] })).toBe("job 'files': id is used by more than one job");
  expect(messageOf({ ...catalog(rule()), jobs: [files, { id: 'spare', title: 'Spare' }] })).toBe("job 'spare': no rule names it");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/catalog.test.ts`
Expected: the new tests FAIL with `parseCatalog did not throw`.

- [ ] **Step 3: Validate jobs in `parseCatalog`**

Add the types above. Report every problem at once, as the function does today, with the exact messages in Step 1. When a job is itself malformed, do not also report the rules that name it. An unused job is reported only when `jobs` and `rules` are otherwise valid lists.

- [ ] **Step 4: Fill in `catalog/rules.json`**

Add `jobs` after `categories`, and `job` to every rule after `category`. Take ids, titles, order and membership from the table under "Jobs in the catalog" in the spec: 15 jobs that hold all 106 rules. Leave the rest of each rule as it is.

- [ ] **Step 5: Document the field**

In `docs/catalog.md`: add `job` to the example and the field table, and a section "Jobs" after "Categories" that says what a job is, how it differs from a rule, and that a job title is a short instruction in our own words. Add `job` to the rows a person fills in under "Add a scanner check". Under "Change a published rule", say that moving a rule to another job breaks no caller.

- [ ] **Step 6: Run everything**

Run: `npm run typecheck && npm test && npm run test:scripts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
npm run build
git add catalog docs/catalog.md src test dist
git commit -m "feat(catalog): name the job that fixes each rule" -m "related #8"
```

---

### Task 2: A report's failures as jobs

**Files:**

- Create: `src/jobs.ts`
- Modify: `src/types.ts` (`Row`), `src/consolidate.ts` (`ruleRow`), `src/render/scorecard.ts` (use the shared severity order)
- Test: `test/jobs.test.ts`, `test/consolidate.test.ts`

**Interfaces:**

- Consumes: `CatalogJob`, `CatalogRule.job`
- Produces:

```ts
// types.ts: Row gains `job?: string`, the job id. An unmapped row has none.

// jobs.ts
export type Severity = CatalogRule['severity'];
export interface OpenJob { id: string; title: string; severity: Severity; rows: Row[] }
export function bySeverity(rows: Row[]): Row[];   // moved from scorecard.ts
export function jobsOf(report: Report, jobs: readonly CatalogJob[]): OpenJob[];
```

- [ ] **Step 1: Write the failing tests**

`test/jobs.test.ts`, with small hand-made rows:

```ts
it('groups the open failures, the most severe job first, then in catalog order', () => {
  // jobs: a, b, c. Failing rows: a/low, c/medium, b/medium, c/high
  expect(jobsOf(report, jobs).map(({ id, severity, rows }) => [id, severity, rows.map((row) => row.ruleId)]))
    .toEqual([['c', 'high', ['c-high', 'c-medium']], ['b', 'medium', ['b-medium']], ['a', 'low', ['a-low']]]);
});

it('leaves out rules that pass, warn, are skipped or are accepted', () => {
  expect(jobsOf(reportWithout, jobs)).toEqual([]);
});

it('puts every failure of the recorded report in one job', () => {
  const recordedReport = recorded<Report>('report.json');
  const open = jobsOf(recordedReport, loadCatalog().jobs);
  expect(open).toHaveLength(8);
  expect(open.flatMap(({ rows }) => rows)).toHaveLength(recordedReport.tally.fail);
});
```

In `test/consolidate.test.ts`: a mapped row carries its rule's `job`, and `expect(report.unmapped[0]).not.toHaveProperty('job')`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/jobs.test.ts test/consolidate.test.ts`
Expected: FAIL, `src/jobs.ts` does not exist.

- [ ] **Step 3: Implement**

Set `job: rule.job` in `ruleRow`, after `category`. Write `jobsOf`. Its rows come out of `bySeverity`, so a job's severity is that of its first row.

- [ ] **Step 4: Update the recorded report**

Run: `npx vitest run -u` twice, then read the diff.
Expected: `test/fixtures/report.json` gains only `job` lines. The scorecard snapshots do not change.

- [ ] **Step 5: Commit**

```bash
npm run test:coverage && npm run build
git add src test dist
git commit -m "feat(report): group failing rules by job" -m "related #8"
```

---

### Task 3: Scanner detail as data

A refactor. The scorecard snapshots must not change by one character.

**Files:**

- Create: `src/render/detail.ts`
- Modify: `src/types.ts`, the three adapters, `src/adapters/shared.ts`, `src/run.ts` (`detailOf`), `src/render/scorecard.ts` (`details`)
- Test: `test/render/detail.test.ts`, the adapter tests, `test/stubs.ts`, `test/render/report-fixture.ts`, `test/run.test.ts`, `test/main.test.ts`, `test/cli.test.ts`

**Interfaces:**

- Produces:

```ts
// types.ts. Every string is the scanner's own text, not shortened and not escaped.
export interface DetailLink { label: string; url: string }
export type DetailCell = string | DetailLink[];
export type DetailBlock =
  | { kind: 'note'; text: string }
  | { kind: 'table'; heading: string; columns: string[]; rows: DetailCell[][] }
  | { kind: 'findings'; heading: string; items: Array<{ severity: string; message: string; resolution: string }> };
export type Detail = Partial<Record<ScannerId, DetailBlock[]>>;

// Adapter.renderDetail becomes:
detail(raw: unknown, primary: string): DetailBlock[];   // [] when nothing to add

// render/detail.ts
export function detailMarkdown(blocks: DetailBlock[]): string;   // '' for []
```

- [ ] **Step 1: Write the failing tests**

`test/render/detail.test.ts`: one test per `kind` with today's exact markdown (`#### ` headings, `- **warning:** …`, `  - What to do: …`), plus:

```ts
it('drops a link that is not a web address and escapes the rest', () => {
  const links = [{ label: 'spec', url: 'javascript:alert(1)' }, { label: 'skill', url: 'https://a.test/s' }];
  expect(detailMarkdown([{ kind: 'table', heading: 'H', columns: ['A', 'B'], rows: [['x|y', links]] }]))
    .toContain('| x\\|y | [skill](https://a.test/s) |');
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `npx vitest run test/render/detail.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement `detailMarkdown` and convert the adapters**

- `isitagentready`: a `note` when the primary URL did not answer, else a `table` with the columns Check, What to do, Links.
- `isagentready`: a `table` with the columns Category, Score.
- `afdocs`: a `table` for scores by section, then `findings` headed Diagnostics.
- Shortening, escaping and the check of a link's address move to the renderer. Adapters no longer import `render/markdown.ts` for detail.
- A table or a list with no rows is left out by the adapter.

- [ ] **Step 4: Update the stubs and callers**

`stub()` returns ``[{ kind: 'note', text: `detail of ${JSON.stringify(raw)}` }]``. A throwing `detail` still logs `detail not rendered` and yields `[]`.

- [ ] **Step 5: Prove that nothing changed**

Run: `npm run test:coverage && git diff --exit-code test/render/__snapshots__ test/fixtures`
Expected: PASS, and no diff.

- [ ] **Step 6: Commit**

```bash
npm run build
git add src test dist
git commit -m "refactor(report): return scanner detail as data" -m "related #8"
```

---

### Task 4: The scorecard, the job summary and the CLI output

**Files:**

- Modify: `src/render/scorecard.ts`, `src/run.ts`, `src/cli.ts`
- Test: `test/render/scorecard.test.ts`, `test/render/report-fixture.test.ts`, `test/cli.test.ts`, `test/main.test.ts`

**Interfaces:**

- Consumes: `jobsOf`, `OpenJob`, `detailMarkdown`, `Detail`
- Produces:

```ts
export interface ScorecardOptions {
  detail: Detail;
  failingPagesCap: number;
  catalog: Pick<Catalog, 'jobs' | 'rules'>;   // replaces `rules`
  fullReport: string;                         // one line of markdown, already safe
}
export function renderScorecard(report: Report, options: ScorecardOptions): string;
export function renderBrief(report: Report, options: Pick<ScorecardOptions, 'catalog' | 'fullReport'>): string;
export function renderSummary(report: Report, options: ScorecardOptions & { path: string }): string;
// RunResult gains `brief: string`, which the CLI prints in place of the scorecard
```

The new top, which is all of `renderBrief`:

```markdown
## 16 rules fail on https://www.andrewconnell.com/, in 8 jobs

🔴 16 fail · 🟡 10 warn · 🟢 49 pass · ⚪ 31 skipped

Full report: [report.html](report.html)

- [IsItAgentReady](https://isitagentready.com/): Level 4 — Agent-Integrated (1 URL)

### Fix first

| # | Job | Severity | Rules |
| --- | --- | --- | --- |
| 1 | Let crawlers and agents in | 🔴 High | 1 |
```

- [ ] **Step 1: Write the failing tests**

```ts
it.each([
  [{ fail: 2, applicable: 2 }, twoFailuresInOneJob, '## 2 rules fail on https://example.com/, in 1 job'],
  [{ fail: 1, applicable: 1 }, oneFailure, '## 1 rule fails on https://example.com/, in 1 job'],
  [{ fail: 0, applicable: 5 }, [], '## No rule fails on https://example.com/'],
  [{ fail: 0, applicable: 0 }, [], '## No rule was judged on https://example.com/'],
])('titles the scorecard by what fails', (tally, rows, title) => {
  expect(render({ tally: { ...ZERO, ...tally }, rows }).split('\n')[0]).toBe(title);
});

it('tallies accepted rules only when there are some', () => {
  expect(render({ tally: { ...ZERO, accepted: 1 } })).toContain(' · ☑️ 1 accepted');
  expect(render()).not.toContain('accepted');
});

it('collapses everything below the jobs, each with its count', () => {
  const titles = [...render(fullReport).matchAll(/<summary><b>(.*?)<\/b><\/summary>/g)].map((m) => m[1]);
  expect(titles).toEqual([
    'Failing rules (2)', 'Warnings (1)', 'Accepted (1)', 'Scanners disagree (1)', 'All rules (5)',
    'Unmapped checks (1)', 'Pages to fix (2)', 'afdocs detail',
  ]);
});

it('keeps scanner text from closing a collapsed section', () => {
  const markdown = render(withMessage('</details><h1>x'));
  expect(markdown).toContain('&lt;/details&gt;&lt;h1&gt;x');
  expect(markdown.match(/<details>/g)).toHaveLength(markdown.match(/<\/details>/g)!.length);
});

it('prints a brief with no HTML in it', () => {
  const brief = renderBrief(report(fullReport), OPTIONS);
  expect(brief).not.toMatch(/<[a-z/]/i);
  expect(renderScorecard(report(fullReport), { ...OPTIONS, detail: {}, failingPagesCap: 5 }).startsWith(brief.trimEnd())).toBe(true);
});
```

Rework the existing tests for the new places. Keep every assertion about content: goals, messages, page counts, pins, links, escapes, `†`, unanswered URLs. In `report-fixture.test.ts`, the check for stray tags becomes `/<(?!br>|\/?(?:details|summary|b)>)[a-z/!]/i`.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/render`
Expected: FAIL on the title and the collapsed sections.

- [ ] **Step 3: Implement the new order**

- A collapsed section is `<details><summary><b>Title (n)</b></summary>`, a blank line, the body, a blank line, `</details>`. GitHub renders the markdown inside only with those blank lines.
- "Failing rules" has a `#### ` heading per job, in the order of the jobs table, then today's `problemItem` for each rule. "Warnings" keeps severity order.
- The title of "Pages to fix" counts distinct pages by `pageKey`. Below it the lists by rule and `failingPagesCap` stay.
- "Not needed this run:" stays in "Accepted", which then also shows with a count of 0.
- "Fix first" with no jobs is left out.
- A section with nothing to show is left out.

- [ ] **Step 4: Simplify `renderSummary`**

It returns the scorecard when that fits. Otherwise it returns the brief, the accepted rules in their short form, and today's note that names `path`. The brief holds at most 15 jobs, so the loop that cut line by line goes away. Keep the tests that count bytes and that stay under `SUMMARY_CAP_BYTES` with 1000 failing rows.

- [ ] **Step 5: Print the brief from the CLI**

`run()` sets `brief`, with `fullReport` as `Full report: [report.html](report.html)`. The CLI prints the brief and then one line, `Files: <output-dir>`, with the folder passed through `inline`. The USAGE line for `--quiet` becomes `do not print the summary`.

The test "prints a scorecard with no such command" now checks both the printed text and the written `scorecard.md` for `##[`.

- [ ] **Step 6: Review the snapshots, then commit**

Run: `npx vitest run -u`, then read `test/render/__snapshots__/scorecard.md` from top to bottom. Every rule, message and link of the old snapshot must still be there.

```bash
npm run test:coverage && npm run build
git add src test dist
git commit -m "feat(report): put the jobs first and collapse the rest" -m "related #8"
```

---

### Task 5: Render `report.html`

**Files:**

- Create: `src/render/html.ts`, `src/render/html-style.ts`
- Modify: `src/render/scorecard.ts` (export the helpers both renderers need: `SCANNERS`, `DOTS`, `cellsOf`, `badPages`, `marked`, the headline and scope words)
- Test: `test/render/html.test.ts`, `test/render/report-fixture.test.ts` (snapshot `__snapshots__/report.html`)

**Interfaces:**

- Consumes: `jobsOf`, `Detail`, the helpers above
- Produces:

```ts
export function escapeHtml(text: string): string;   // & < > " '  safe in text and in a quoted attribute
export function renderHtml(report: Report, options: {
  detail: Detail;
  catalog: Pick<Catalog, 'jobs' | 'rules' | 'categories'>;
  font: string;      // base64 of the woff2 file, '' for none
}): string;
```

- [ ] **Step 1: Write the failing tests**

```ts
const HOSTILE = `</style><script>alert(1)</script>"'><img src=x onerror=alert(1)>`;

it('is one closed document that loads nothing and runs nothing', () => {
  const html = renderHtml(recordedReport, OPTIONS);
  expect(html).toMatch(/^<!doctype html>\n<html lang="en">/);
  expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'">`);
  expect(html).not.toMatch(/<(script|link|img|iframe)\b/i);
  expect(html).not.toMatch(/\son[a-z]+=/i);
});

it('keeps hostile text as text wherever it can appear', () => {
  // HOSTILE as message, title, category, URL, severity, unavailable reason,
  // unanswered reason, accept reason, pin, grade, level name, and each string of a detail block
  const html = renderHtml(hostileReport, { ...OPTIONS, detail: hostileDetail });
  expect(html).not.toMatch(/<(script|img)\b/i);
  expect(html.match(/<\/style>/g)).toHaveLength(1);
});

it('links web addresses only', () => {
  const html = renderHtml(withLink('javascript:alert(1)'), OPTIONS);
  expect(html).not.toContain('href="javascript:');
});

it.each([
  [noFailures, 'No rule fails'],
  [nothingJudged, 'No rule was judged'],
])('says so when there is nothing to fix', (given, title) => {
  const html = renderHtml(given, OPTIONS);
  expect(html).toContain(title);
  expect(html).not.toContain('id="fix-first"');
});

it('gives a page that fails many rules one row', () => {
  const html = renderHtml(homePageFailsTen, OPTIONS);
  const pages = html.split('id="pages"')[1]!.split('</section>')[0]!;
  expect(pages.match(/<tr>/g)).toHaveLength(2);   // the header and the page
  expect(pages.match(/<li>/g)).toHaveLength(10);
});

it('shows every scanner answer, the marks and the accepted rules', () => {
  // one row each with †, ⚫, (n/m pages), ☑️ and a disagreement, plus one unmapped check
  for (const mark of ['†', '⚫', '2 of 3 pages', '☑️', 'Scanners disagree', 'Unmapped checks']) {
    expect(renderHtml(marked, OPTIONS)).toContain(mark);
  }
});

it('says when a scanner was unavailable and which URLs did not answer', () => {
  expect(renderHtml(partial, OPTIONS)).toContain('Unavailable: down');
  expect(renderHtml(partial, OPTIONS)).toContain('HTTP 500');
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run test/render/html.test.ts`
Expected: FAIL, the module does not exist.

- [ ] **Step 3: Implement the page**

Sections in this order, each a `<section>` with an `<h2>`, left out when empty:

| Id | Content |
| --- | --- |
| `summary` | Title as in the scorecard, the target as a link, a bar and a legend of the tally, one card per scanner |
| `fix-first` | One `<details>` per job: number, title, severity, rule count. The first is open. Inside: each rule with its goal, each scanner's message, pin notes and links |
| `pages` | A table: page, the rules it fails, the rules it warns on. Most failures first, then most warnings, then report order |
| `warnings` | Rules that warn, by severity |
| `accepted` | Rule, reason, what the scanners say today, then entries not needed |
| `disagreements` | Rule, then each scanner's dot and message |
| `rules` | One `<details>` per category: a circle per rule and the counts in the `<summary>`, a table inside with failures first. Open when the category has a failure. The legend is above |
| `unmapped` | The same table |
| `detail` | Each scanner's unanswered URLs, then its `DetailBlock`s. `n/m` cells of a score table stay text |

- Give each dot `role="img"` and an `aria-label` with the word. Use real `<table>`, `<th scope>` and `<summary>` elements.
- Shorten messages with `shorten`. Build every `href` with `webUrl`.
- A card for a level shows `Level n` and its name. The report does not hold the highest level, so do not draw one.
- The footer gives the tool's name and version, and `generatedAt`.

- [ ] **Step 4: Write the stylesheet**

`export const STYLE: string` in `html-style.ts`, from the design system:

| Part | Value |
| --- | --- |
| Page, column, card | `#EFEBE0`, `#F4F1EA`, `#FFFFFF` |
| Text, secondary text | `#0E1F43`, `#55617A` |
| Borders | `#E3DECF`, strong `#D7D1BF` |
| Accent (link underline, focus ring) | `#D96200` |
| Bar | fail `#DD2E44`, warn `#F9C937`, pass `#1F8A5B`, skip white with a `#8A8675` border |
| Radius | cards 12px, controls 6px, tags 2px |
| Font | `Sora, system-ui, sans-serif`. Title 48px/800, `h2` 28px/700, job title 18px/700, body 14px/1.6 |
| Column | 1120px at most, 48px padding, 20px on a phone |

`renderHtml` adds the `@font-face` rule with a `data:font/woff2;base64,` source (weight `100 800`), and leaves it out when `font` is `''`. Wide tables scroll inside their own box. Add a print style that keeps the colors.

- [ ] **Step 5: Look at it**

Add the snapshot test with `font: ''`. Then open `test/render/__snapshots__/report.html` in a browser at 1280px and at 390px, and compare it with the images in [the comment on #8](https://github.com/andrewconnell/agentic-rollcall/issues/8#issuecomment-8197472513). Nothing may be cut off, and the page itself may not scroll sideways.

- [ ] **Step 6: Commit**

```bash
npm run test:coverage && npm run build
git add src test dist
git commit -m "feat(report): render the report as one HTML page" -m "related #8"
```

---

### Task 6: Write the file and tell the reader where it is

**Files:**

- Create: `assets/sora-latin-wght-normal.woff2`, `assets/sora-LICENSE.txt`
- Modify: `src/run.ts`, `src/main.ts`, `action.yml`, `README.md` (Outputs table), `examples/weekly-scan.yml`
- Test: `test/run.test.ts`, `test/main.test.ts`, `test/cli.test.ts`, `test/stubs.ts`, `scripts/action-yml.test.mts`, `scripts/examples.test.mts`

**Interfaces:**

- Consumes: `renderHtml`, `renderSummary`, `renderBrief`
- Produces:

```ts
// RunEnv gains:
font: string;             // base64; liveEnv reads assets/, stubEnv gives ''
runUrl: string | null;    // the workflow run's page; liveEnv gives null, main.ts fills it in
// RunResult.files gains `html: string`, which is <output-dir>/report.html
// the action gains the output `report-html`
```

- [ ] **Step 1: Add the font**

```bash
cd "$(mktemp -d)" && npm pack @fontsource-variable/sora@6.0.1 && tar xzf ./*.tgz
```

Copy `package/files/sora-latin-wght-normal.woff2` (32,816 bytes) and `package/LICENSE` (as `sora-LICENSE.txt`) into `assets/`. Do not add the package as a dependency.

- [ ] **Step 2: Write the failing tests**

```ts
// run.test.ts: "writes the four files" becomes five, with
expect(files.html).toBe(join('out', 'report.html'));
expect(written.get(files.html)).toBe(renderHtml(report, { detail, catalog: loadCatalog(), font: '' }));

// run.test.ts, liveEnv
expect(Buffer.from(liveEnv(() => {}).font, 'base64').subarray(0, 4).toString()).toBe('wOF2');

// main.test.ts
it.each([
  [{ GITHUB_SERVER_URL: 'https://ghe.test', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '7' },
    'Full report: `report.html`, in [this run\'s artifacts](https://ghe.test/o/r/actions/runs/7#artifacts) if your workflow keeps it.'],
  [{}, 'Full report: `report.html`, in this run\'s artifacts if your workflow keeps it.'],
])('says where the full report is', async (extra, line) => { /* the summary contains `line` */ });
```

`report-html` is `join('out', 'report.html')` in the outputs test. In `scripts/action-yml.test.mts`, add `'report-html'` after `'scorecard'`. In `scripts/examples.test.mts`:

```ts
test('weekly-scan.yml keeps the readable report as a file that a browser opens', () => {
  const upload = steps.filter((step) => step.uses?.startsWith('actions/upload-artifact@'))[1]!;
  assert.equal(upload.if, 'always()');
  assert.equal(upload.with!['archive'], false);
  assert.equal(upload.with!['path'], `${action.inputs['output-dir']!.default}/report.html`);
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `npm test && npm run test:scripts`
Expected: FAIL on the missing file, output and step.

- [ ] **Step 4: Implement**

- `liveEnv` reads the font from `new URL('../assets/sora-latin-wght-normal.woff2', import.meta.url)`, as the top of `run.ts` reads `package.json`. `src/` and `dist/` are both one level below the root.
- `main` builds `runUrl` only when all three variables are set, and passes `{ ...runEnv(log), runUrl }` to `run`.
- `run` renders the scorecard file with the relative link, and the summary with the line from Step 2.
- Write `report.html` after `scorecard.md`.

- [ ] **Step 5: Update the action, the example and the outputs table**

- `action.yml` output `report-html`: `Path of the HTML report, one file that opens in a browser.`
- `README.md` Outputs table: a `report-html` row in the same place.
- `examples/weekly-scan.yml`: add the step from "Getting the file to a reader" in the spec, after "Keep the report". The guard test for the folder reads the first upload step, so the order matters.

- [ ] **Step 6: Run everything, then commit**

Run: `npm run typecheck && npm run typecheck:scripts && npm run test:coverage && npm run test:scripts && npm run lint:workflows`
Expected: PASS.

```bash
npm run build
git add assets src test scripts examples action.yml README.md dist
git commit -m "feat: write report.html beside the scorecard" -m "related #8"
```

---

### Task 7: Documentation and a real run

**Files:**

- Create: `docs/adrs/0008-every-rule-belongs-to-one-job.md`
- Modify: `README.md`, `docs/adrs/README.md`, `docs/specs/agentic-rollcall-design.md`, `CLAUDE.md` (Repo Structure)

- [ ] **Step 1: Update the README**

- Introduction: the report is also an HTML page.
- "Read the scorecard": the new order, what a job is, that the sections below the jobs are collapsed, and that the CLI prints the top only.
- A short section "Open the full report": the second upload step, that `archive: false` needs `actions/upload-artifact` v7 or later, and that the file can be sent to someone as it is.
- Keep the anchors that other parts of the README link to.

- [ ] **Step 2: Record the decision**

ADR 0008 from the template: every rule belongs to one job, and a job has a title only. The options are the three in the "How failures are grouped" row of the spec. Link #8 and the spec. Add it to the index. Add `report.html` and `report-html` to "Outputs" in the founding design, and `assets/` to the tree in `CLAUDE.md`.

- [ ] **Step 3: Scan a real site**

Run: `node dist/cli.js scan https://www.andrewconnell.com/ --output-dir .build/real`
Expected: the brief in the terminal, and five files. Open `.build/real/report.html`. The number of jobs and rules matches the brief.

- [ ] **Step 4: Check it on GitHub**

Push the branch. From a scratch repository, run the example workflow with the action pinned to the branch's commit. Check that:

- the job summary's collapsed sections open and their tables render;
- the link in the summary goes to the run's artifacts;
- `report.html` opens in the browser with its font and styles.

If the browser shows it without styles, stop and tell Andrew: the spec assumes that it works.

- [ ] **Step 5: Commit and open the pull request**

```bash
git add README.md CLAUDE.md docs
git commit -m "docs: describe the jobs and the HTML report" -m "related #8"
```

Title: `feat: readable report with jobs first and one HTML file`. In the description, say that `scorecard.md` changes shape for anyone who reads it by machine, and that the badge does not change.

- [ ] **Step 6: Delete this plan from the branch before the squash merge**

```bash
git rm docs/superpowers/plans/issue-008-20261229-readable-report.md
git commit -m "chore: remove the finished plan" -m "related #8"
```
