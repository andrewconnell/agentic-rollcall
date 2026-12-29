# Accept List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a caller name rules that fail on purpose in a YAML file, so those rules leave "Fix first", "Warnings", the tally, the badge and `fail-on`, while every scanner's verdict stays visible.

**Architecture:** A new module `src/accept.ts` owns the feature: it parses and validates the file up front with the other inputs, and it applies the list to a consolidated `Report` as a pure step between `consolidate` and rendering. The renderers read optional fields the step adds. The badge and `fail-on` need no change, because both read the tally.

**Tech Stack:** TypeScript (erasable syntax only, `nodenext`, `.ts` import specifiers), Vitest at 100% coverage, `yaml` (already a dependency), esbuild bundle to committed `dist/`.

**Spec:** `docs/specs/issue-003-20261229-accept-list-design.md`

## Global Constraints

- The row's `verdict`, `flag` and `cells` are never changed by acceptance.
- Additions to `src/types.ts` are optional fields; `schemaVersion` stays `1`.
- An accepted row is counted in `tally.accepted` and in none of `pass`, `warn`, `fail`, `skip`, `applicable`.
- A mistake in the file is an input error that stops the run before any URL is sent: CLI exit `2`; action `::error::` and exit `1`. The error names the path and the entry, and echoes no file content beyond a rule id or scanner id.
- Every string from the file goes through `cell()`, `inline()` or `shorten()` from `src/render/markdown.ts` when rendered, and through the neutraliser in `src/neutralise.ts` when logged.
- Pin comparison: trim both messages and collapse every run of whitespace to one space, then compare for equality.
- Committed `dist/` (including `dist/licenses.txt`) equals a fresh `npm run build`.
- Conventional Commits, 50-character titles, bulleted bodies, `related #3` footer. Commit locally; do not push.
- Markdown prose is one line per paragraph; ordered list items are all `1.`; docs state no counts of rules or checks.
- Nothing from a private repository, and no scanner prose, enters the tree.

## Review Focus

1. The accept file names a rule whose scanners were all unavailable this run (verdict `skip`): the entry is listed as not needed for this run, the run does not fail, and the wording does not tell the owner to delete an entry that will be needed next run. (Task 2, Task 3)
1. A pin names a scanner that did not fail the rule this run, while another scanner did: the pin does not match and the rule is not accepted. (Task 2)
1. A reason or pinned message holds markdown, `##[` or a newline: it cannot create a link, an image, a workflow command or a broken table row. (Task 3)
1. The file is empty, or `accept:` is an empty list: valid, nothing accepted, no "Accepted" section. (Task 1, Task 3)
1. The accept file is given with `fail-on: fail` and every failing rule is accepted: exit code `0`, badge value excludes them, and the scorecard still lists each under "Accepted". (Task 2)

## File Structure

| Path | Responsibility |
| --- | --- |
| `src/accept.ts` (new) | Parse and validate the accept file; apply the list to a `Report` |
| `src/types.ts` | Optional `accepted` on `Row`, `accepted` on `Tally`, `acceptList` on `Report` |
| `src/inputs.ts` | Read the `accept-file` input into `Options.acceptList` |
| `src/run.ts` | Call `applyAcceptList` after `consolidate`; log what was accepted |
| `src/main.ts`, `src/cli.ts`, `action.yml` | The input, the flag and the `accepted` output |
| `src/render/scorecard.ts` | Tally text, "Accepted" section, pin mismatch lines, ☑️ in the table, legend |
| `examples/accept.yml` (new), `README.md`, `docs/adrs/0007-*.md` (new) | Docs |

---

### Task 1: Parse and validate the accept file, and wire the input

**Files:**
- Create: `src/accept.ts`, `test/accept.test.ts`
- Modify: `src/inputs.ts`, `src/main.ts`, `src/cli.ts`, `action.yml`, `test/inputs.test.ts`, `test/main.test.ts`, `test/cli.test.ts`, `scripts/action-yml.test.mts` (only if its tables need the new name)

**Interfaces — Produces:**

```ts
// src/accept.ts
export interface AcceptEntry {
  rule: string;
  reason: string;
  pin: Partial<Record<ScannerId, string>> | null;
}
/** Throws Error naming `path` and the entry. Never echoes file content. */
export function parseAcceptFile(path: string, content: string, catalog: Catalog): AcceptEntry[];
```

`Options` gains `acceptList: AcceptEntry[] | null` (`null` when no file was given). `RawInputs` gains `acceptFile: string`. Action input `accept-file` (default `''`, description "Path to a YAML file of rules that fail on purpose."). CLI flag `--accept-file <path>`.

- [ ] **Step 1: Write failing tests** in `test/accept.test.ts` for `parseAcceptFile`, using a three-rule inline catalog (`rule-a`, `rule-b`, `rule-c`):
  - a valid file with one plain entry and one pinned entry returns two entries, the second with `pin: { isagentready: 'No header found.' }`;
  - `accept: []`, and an empty file, return `[]`;
  - each of these throws an `Error` whose message contains the path and identifies the entry by position or rule id: not YAML; the top level is not a map with an `accept` list; an entry that is not a map; a missing `rule`; `rule: no-such-rule` (message contains `no-such-rule`); the same rule twice; a missing, empty or whitespace-only `reason`; `reason` that is not a string; `pin` that is not a map; `pin: { nope: 'x' }` (message contains `nope`); a pin value that is not a non-empty string; an unknown key on an entry (message names the key);
  - a file whose bad line holds the marker string `SECRET-MARKER` in a reason of the wrong type: the error message does not contain the marker;
  - a YAML syntax error reports the path and the line and column, and no file content.
- [ ] **Step 2:** Run `npx vitest run test/accept.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `parseAcceptFile` by narrowing from `unknown`. Reuse the YAML parsing helper in `src/inputs.ts` that already hides file content (export it if it is not exported; do not copy it). Use `SCANNER_IDS` for pin keys and the catalog's rule ids for `rule`.
- [ ] **Step 4:** Run the test file. Expected: PASS.
- [ ] **Step 5: Write failing tests** for the wiring:
  - `test/inputs.test.ts`: `acceptFile: ''` gives `acceptList: null`; a path to a valid temp file gives the parsed entries; a missing file throws naming the path; a file with an unknown rule id throws. `parseInputs` uses the bundled catalog (`loadCatalog()`), so the temp file names a real rule id from `catalog/rules.json` (read one in the test, do not hard-code a count).
  - `test/main.test.ts`: with `INPUT_ACCEPT-FILE` set to a bad file, the action writes one `::error::` line, exits `1`, and no adapter is called.
  - `test/cli.test.ts`: `--accept-file <bad>` exits `2` with the message on stderr and no adapter called; `--help` text lists the flag.
- [ ] **Step 6:** Implement: read the file in `parseInputs` with the same reader used for `afdocs-config`, before any network use; add the input to `action.yml`, the env read in `main.ts`, and the flag in `cli.ts`. Keep the input names in the one place `scripts/action-yml.test.mts` reads.
- [ ] **Step 7:** Run `npm test && npm run test:scripts && npm run typecheck`. Expected: PASS.
- [ ] **Step 8:** Rebuild, commit `dist/`. Commit: `feat: read and validate an accept file`.

### Task 2: Apply the accept list to the report

**Files:**
- Modify: `src/types.ts`, `src/accept.ts`, `src/run.ts`, `src/main.ts`, `action.yml`, `test/accept.test.ts`, `test/run.test.ts`, `test/main.test.ts`, `test/render/badge.test.ts`

**Interfaces:**
- Consumes: `AcceptEntry` from Task 1; `Report`, `Row`, `Tally` from `src/types.ts`.
- Produces:

```ts
// src/types.ts additions (all optional)
interface Row { accepted?: { reason: string } }
interface Tally { accepted?: number }
interface Report {
  acceptList?: {
    unused: string[];   // rule ids whose verdict was pass or skip this run
    unmatchedPins: Array<{ rule: string; scanner: ScannerId; pinned: string; current: string | null }>;
  };
}
// src/accept.ts
/** Pure. Returns a new Report; the input is not mutated. */
export function applyAcceptList(report: Report, entries: AcceptEntry[]): Report;
```

Rules, from the spec:

- An entry applies to the row in `report.rows` with that `ruleId`. Unmapped rows are never accepted.
- No pin: the row is accepted when its `verdict` is `fail` or `warn`.
- With a pin: the row is accepted when its verdict is `fail` or `warn` AND every cell whose status is `fail` or `warn` belongs to a scanner named in the pin AND that cell's message equals the pinned message under the comparison in Global Constraints. A pinned scanner whose cell is `pass`, `skip`, `error` or absent is ignored when the failing cells all match.
- For each failing or warning cell that breaks a pin, add one `unmatchedPins` item: `current` is that cell's message, `pinned` is the pin for that scanner, or, when the pin does not name that scanner, `pinned` is `''`.
- A row with verdict `pass` or `skip` is never accepted; its rule id goes to `unused`.
- The returned report has `tally` recomputed: accepted rows counted only in `accepted`; `acceptList` always set (possibly with two empty lists); `accepted` set on each accepted row. `applyAcceptList(report, [])` sets `tally.accepted` to `0` and both lists empty.
- `run()` calls it only when `options.acceptList` is not `null`, so a run without a file produces a report with none of the new fields.

- [ ] **Step 1: Write failing tests** in `test/accept.test.ts` with hand-built reports (reuse the report builders in `test/consolidate.test.ts` or `test/stubs.ts`; extract them to `test/stubs.ts` if they are local):
  - a failing row with a plain entry: `accepted: { reason }` set; `tally.fail` one lower, `tally.applicable` one lower, `tally.accepted === 1`; `verdict` still `fail`; the input report is unchanged (deep-equal to a clone taken before);
  - a warning row with a plain entry is accepted the same way;
  - a passing row and a skip row with entries: not accepted, both ids in `unused`, tally unchanged apart from `accepted: 0`;
  - pinned, one failing scanner, message equal apart from whitespace and a trailing newline: accepted;
  - pinned, message differs: not accepted, one `unmatchedPins` item with both messages, the row stays in the tally as `fail`;
  - pinned to `isagentready`, but `isitagentready` is the failing cell: not accepted, `unmatchedPins` has `{ scanner: 'isitagentready', pinned: '', current: <its message> }`;
  - two failing scanners, the pin names both and both match: accepted; the pin names one: not accepted;
  - a pinned scanner whose cell passes while the other pinned scanner's failing cell matches: accepted;
  - an entry for a rule id that only appears in `unmapped`: cannot occur (the parser rejects unknown rule ids, and unmapped ids are not catalog ids), so assert instead that an unmapped row with the same string as a catalog id is left untouched;
  - every failing row accepted: `tally.fail === 0`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `applyAcceptList` and the type additions. Reuse the tally function in `src/consolidate.ts` (export it, and give it the accepted rule) so the counting rule lives in one place.
- [ ] **Step 4: Write failing tests** for the wiring:
  - `test/run.test.ts`: with `acceptList` set and a failing rule accepted, `failOn: 'fail'` gives `exitCode: 0` when it was the only failure and `1` when another rule still fails; the fail sentence counts only unaccepted rules; `deps.log` gets one line stating how many rules were accepted, one line naming each unused entry, and one line naming each rule whose pin did not match, all neutralised; without a file the report has no `acceptList`, no `tally.accepted` and no row with `accepted`, and `report.json` is byte-identical to today's for the same input;
  - `test/render/badge.test.ts`: a tally with `accepted: 3` renders `pass/applicable` from the remaining counts and contains no `3` from the accepted count;
  - `test/main.test.ts`: the `accepted` output is written (`0` without a file).
- [ ] **Step 5:** Implement the `run.ts` call, the log lines and the `accepted` action output (declare it in `action.yml`).
- [ ] **Step 6:** Run `npm test && npm run test:scripts && npm run typecheck`. Expected: PASS.
- [ ] **Step 7:** Rebuild, commit `dist/`. Commit: `feat: stop counting rules the caller accepted`.

### Task 3: Show accepted rules in the scorecard

**Files:**
- Modify: `src/render/scorecard.ts`, `test/render/scorecard.test.ts`, `test/render/report-fixture.test.ts` (add one accepted fixture variant), snapshots under `test/render/__snapshots__/`

**Interfaces:**
- Consumes: the optional `accepted`, `tally.accepted` and `acceptList` fields from Task 2. No signature changes to `renderScorecard`, `renderSummary` or `renderFailingPages`.

Layout additions:

- Tally line: append ` · N ☑️ accepted` when `tally.accepted` is above zero.
- "Fix first" and "Warnings" skip rows that have `accepted`.
- A rule listed in `acceptList.unmatchedPins` stays in "Fix first" or "Warnings" and gets, per item, the lines `Accepted earlier, but <scanner> no longer says what was pinned.`, `Pinned: <pinned>` and `Now: <current>`; when `pinned` is `''`, the first line is `Accepted earlier, but the pin does not cover <scanner>.` and there is no `Pinned:` line.
- New section `### Accepted`, after "Warnings" and before "Scanners disagree", omitted when there are no accepted rows and no unused entries. One entry per accepted row: `- ☑️ **<title>** (<severity>)`, then `Reason: <reason>`, then one line per cell whose status is `fail` or `warn`: `<scanner display name> <dot>: <message>` with the failing-page count where the existing problem entries show one. After the entries, when `acceptList.unused` is not empty: the line `Not needed this run:` and one item per rule, `<title> passes or was not judged; if it keeps passing, remove it from the accept file.`
- "All rules": a row with `accepted` gets ` ☑️` after its title. The legend line gains `☑️ accepted by the site owner (not counted)`.
- `renderSummary` (the shortened job summary) keeps the tally line with the accepted count and the "Accepted" section's entry titles and reasons; it may drop the per-scanner lines.
- "Pages to fix" is unchanged: an accepted rule's failing pages are still listed.

- [ ] **Step 1: Write failing tests** in `test/render/scorecard.test.ts`:
  - one accepted failing row: absent from "Fix first"; present under "### Accepted" with the reason and the scanner's current message; the tally line ends ` · 1 ☑️ accepted`; the table row's title carries ☑️; the legend mentions ☑️;
  - an accepted warning row is absent from "Warnings" and present under "Accepted";
  - no accepted rows and no unused entries: no "### Accepted" heading and no `☑️ accepted` in the tally line; a report without the new fields renders byte-identically to the current snapshot;
  - an unused entry alone: the "Accepted" section appears with only the "Not needed this run:" list;
  - an unmatched pin: the rule is in "Fix first" with the three lines; with `pinned: ''` the two-line form;
  - a reason `![x](https://evil.test/a.png) | a\nb ##[error]z <b>` renders with escaped brackets, pipe and angle brackets, on one line, and the scorecard contains no `##[` and no raw `<b>`;
  - a reason longer than the message cap is shortened with an ellipsis;
  - `renderSummary` over the cap keeps the accepted count and the accepted titles.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement in `src/render/scorecard.ts`, reusing the existing problem-entry helper for the per-scanner lines.
- [ ] **Step 4:** Add to `test/render/report-fixture.test.ts` a second file snapshot, `scorecard-accepted.md`, built from the same recorded report with `applyAcceptList` and one entry for the rule that maps the isagentready AI-crawler check (look its id up in the catalog by that check id; do not hard-code a title). Read the snapshot top to bottom as the site owner would and describe it in your report.
- [ ] **Step 5:** Run `npm test`. Expected: PASS, the existing `scorecard.md` snapshot unchanged.
- [ ] **Step 6:** Rebuild, commit `dist/`. Commit: `feat: show accepted rules in the scorecard`.

### Task 4: Docs, example and end-to-end check

**Files:**
- Create: `examples/accept.yml`, `docs/adrs/0007-a-rule-is-accepted-whole.md`
- Modify: `README.md`, `docs/adrs/README.md`, `examples/weekly-scan.yml`, `scripts/examples.test.mts`, `CLAUDE.md` (only if it lists inputs or source files)

- [ ] **Step 1:** `examples/accept.yml`: two entries, one plain and one pinned, using real rule ids from the catalog, with reasons a stranger would understand. `scripts/examples.test.mts` gains a test that parses it with `parseAcceptFile` against the bundled catalog, so a renamed rule id breaks the build.
- [ ] **Step 2:** `examples/weekly-scan.yml`: add a commented `accept-file` line and the checkout step it needs, following the file's existing style.
- [ ] **Step 3:** README: the `accept-file` row in the inputs table and the `accepted` row in the outputs table (the examples test checks both tables against `action.yml`); a section "Accept a failure you chose" with the file format, what an accepted rule looks like in the scorecard, that a rule is accepted whole, how to copy a message from the scorecard into a pin, what happens when a pin stops matching, and that mistakes in the file stop the run. Update every sentence that says a failing rule always counts (the limits section says there is no per-rule exclude setting).
- [ ] **Step 4:** ADR 0007 from the template: context, the decision (accepted whole; verdict never rewritten; pins optional; file, not inline input), the alternatives from the spec's Approaches table, consequences. Link issue #3. Update the index.
- [ ] **Step 5:** End to end, with no hosted scanner: serve `test/fixtures/site/` with `scripts/serve-fixture-site.mts`, run the built CLI with `--scanners afdocs --fail-on fail` and no accept file, note a failing rule id from `report.json`, write a temp accept file for every failing rule, run again with `--accept-file`, and confirm exit `0`, `tally.fail === 0`, the "Accepted" section, and a badge without those rules. Record both runs in the report.
- [ ] **Step 6:** Full gate: `npm run typecheck && npm run typecheck:scripts && npm test && npm run test:coverage && npm run build && npm run test:scripts && npm run lint:workflows`, and `git status` clean after the build.
- [ ] **Step 7:** Commit: `docs: document the accept file`.
