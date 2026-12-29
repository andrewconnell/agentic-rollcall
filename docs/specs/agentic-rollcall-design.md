# Agentic Rollcall: one agent-readiness scan for all my sites — design

- **Issue:** #1
- **Date:** 2026-12-29

## Intent

Three services score how well a site serves AI agents: [isitagentready.com](https://isitagentready.com/), [isagentready.com](https://isagentready.com/) and [afdocs](https://afdocs.dev/). Each has its own checks, its own result shape and its own report. Many checks overlap, so one problem shows up two or three times in different words, and a fix has to be verified in each place.

The author's site repository and the three project repos (`purge-or-keep`, `zonekeeper`, `slingshot`) each carry their own copy of the scan scripts, jq reports and workflows for two of the three. isagentready.com is not scanned by any of them.

Agentic Rollcall is one tool Andrew owns that runs all three scanners, maps their results onto one rule catalog, and produces one report that says what is wrong once. It is a public project so any repo of his can call it, and so others can too.

## Names

| Where | Name |
| --- | --- |
| Repo, `uses:`, CLI command | `agentic-rollcall` (`andrewconnell/agentic-rollcall`) |
| Marketplace title, site headline | Rollcall for Agent Readiness |
| Project site | `agentic-rollcall.andrewconnell.com` (Claude's call, follows the other project sites) |

## Goals

- One GitHub Action and one CLI, sharing one code path, that scan a public URL with all three scanners.
- One rule catalog: each canonical rule lists the check ids that mean the same thing in each scanner.
- One report in several forms: JSON, a markdown scorecard, an HTML page, an SVG badge.
- Each canonical rule appears once, with every scanner's verdict beside it.
- Easy to adopt: one `uses:` step with a URL, sensible defaults, no secrets.
- Listed on the GitHub Marketplace, with a project site like the other project sites.
- Replace the scan scripts and workflows in the author's site repository and the three project repos.

## Non-goals (phase 1 aggregator)

- Running any check natively. Every verdict comes from one of the three scanners.
- A blended score or grade across scanners. Weighting three methodologies is a later design.
- A hosted web checker or HTTP API.
- Storing history or drawing trends. The JSON report is the unit a caller may keep.
- Making the hosted scanners work on private, preview or localhost URLs.

## Anti-goals

- Copying code or checkpoint text from the AGPL-3.0 `isagentready/isagentready` repo, or prose from any scanner. That would bind this MIT project to their licence.
- Hiding a disagreement between scanners behind one merged verdict.
- Failing a caller's workflow because a third-party scanner is down or rate limited.
- Dropping a scanner check from the report because the catalog does not know it yet.

## Constraints

- **Licences.** afdocs is MIT. The `isagentready` npm package (CLI and SDK over their public API) is MIT. The `isagentready/isagentready` repo is AGPL-3.0 and is not used. isitagentready.com is a closed hosted service.
- **Hosted scanners need a public URL.** isitagentready.com and isagentready.com fetch the target themselves. afdocs runs where the action runs, so it alone can scan a preview or localhost build.
- **Quotas.** The isagentready.com public API limits requests per address per hour, and a shared GitHub runner address may already be spent. The isitagentready.com scan endpoint is not a documented contract and has returned invalid JSON before.
- **Scanners change.** Check ids, result shapes and methodologies move. afdocs is pinned by version today because the report reads its JSON shape; isagentready.com versions its methodology.
- **Scanning publishes.** A scan submits the URL to third-party services, and isagentready.com keeps public rankings. The README must say so.
- **Repo conventions.** The new repo follows `purge-or-keep`: TypeScript only, committed `dist/` checked against a fresh build, release-please with `vX.Y.Z` tags and a floating major tag, actions pinned by SHA with `actions.lock`, actionlint and zizmor, ADRs, tests gating PRs.

## Approaches

| Approach | What it is | Trade-off |
| --- | --- | --- |
| **Standalone repo: TypeScript action and CLI (chosen)** | New public repo, `action.yml` plus bundled `dist/`, same code as a CLI; three scanner adapters, a catalog file, three renderers | A new project to release and maintain; about a week with tests |
| Composite action in the author's site repository | Wrap the existing bash and jq scripts, add the third scanner and a merge step | Fastest, but jq is a poor fit for deduping three result shapes, other repos would depend on the site repo, and there is no CLI |
| Reusable workflow | Other repos call a whole job with `workflow_call` | Callers cannot compose it into their own jobs or use the report in later steps, and it still needs the merge code underneath |

Andrew picked the standalone repo, public, with the Marketplace listing and a project site.

Within the aggregator, two shapes were also weighed against it and deferred: an own engine that reimplements every check natively (weeks of work and constant upkeep), and a hybrid where native checks replace remote ones over time. The adapter boundary below keeps the hybrid open without building it.

## Design

### Flow

1. Read inputs: the URL, which scanners to run, scanner options.
1. Run the selected scanner adapters concurrently. Each returns its native score and a list of normalized check results, or an "unavailable" result with the reason.
1. Join the results to the catalog to build one row per canonical rule.
1. Render the JSON report, the markdown scorecard, the HTML page and the SVG badge.
1. In an action run, append the scorecard to the job summary, shortened when it passes GitHub's size limit, and set outputs.

### Scanner adapters

One module per scanner behind one interface, so a later native check or a fourth scanner is another adapter.

| Adapter | How it runs | Native headline |
| --- | --- | --- |
| isitagentready | `POST https://isitagentready.com/api/scan` | A level and level name, no score |
| isagentready | The MIT `isagentready` SDK: start a scan, poll until complete | Score, grade, weighted categories |
| afdocs | The pinned `afdocs` package | Score, grade, per-page results |

Each adapter maps its statuses onto one set: `pass`, `warn`, `fail`, `skip`, `error`. It keeps the scanner's own message, the scanner's link for the check where one exists, and for afdocs the failing pages.

An adapter that cannot get a result (network error, invalid response, rate limit, timeout) returns "unavailable" with the reason. The report shows that scanner as unavailable and its column as empty. The run continues.

The adapters treat a list of URLs differently (Andrew asked for multi-page scans of the hosted scanners; the shape is Claude's):

- isitagentready runs once per URL in `urls`. A URL that gives no answer is recorded with its reason, and the scorecard says how many answered. The level and the next level's requirements come from the primary URL only. The adapter has a time budget below its deadline, so a slow scan keeps the answers it has.
- isagentready runs once for the site of the primary URL. Its hosted scans are keyed by domain, and its per-page scan is not enabled in production.
- afdocs uses its own page list, below.

afdocs needs page selection. The adapter accepts an afdocs config file from the caller and passes its pages and options through. The stratified sitemap sampler in the author's site repository stays there in phase 1 and feeds that input (Claude's call; moving it into Rollcall is a later option).

### The rule catalog

A data file in the repo, validated against a schema at build and test time. Each canonical rule has:

- a stable id, a title and a short description, written in Rollcall's own words;
- a category and a severity, both Rollcall's own;
- reference links to the governing spec or standard;
- a scope, `site` or `page`: a site rule (such as `robots.txt`) has one answer however many pages are scanned; a page rule can differ per page;
- per scanner, the check ids that this rule covers.

The catalog holds only ids, Rollcall's own wording and links. Fix guidance is a link to each scanner's own page for the check, never copied text.

A scanner check that no rule maps is never dropped: it appears in the report as its own row in an "unmapped" group. A scheduled canary workflow in the new repo compares the catalog with each scanner's current check list and opens an issue when a check is new, renamed or gone, the way `hugo-canary.yml` does in `purge-or-keep`.

### Consolidation

- One row per canonical rule, holding each scanner's status, message and link.
- Status order, worst first: `fail`, `warn`, `pass`. The row's verdict is the worst of these that any scanner gave it.
- `skip` covers a scanner's "not applicable" or "neutral" result. `error` means the scanner could not run that check. Neither is a verdict: a row with only `skip` and `error` cells is `skip`, and neither ever trips `fail-on`.
- A rule is "applicable" for the tally when at least one scanner gave it `pass`, `warn` or `fail`.
- A disagreement is a row where one scanner says `pass` and another says `fail`. `warn` beside `pass` or `fail`, and `skip` or `error` beside anything, are not disagreements.
- Scope differs by scanner: the hosted scanners judge the one submitted URL, afdocs judges a page list. The afdocs cell shows afdocs' own verdict for the check, with the count of failing pages over pages tested beside it, so a cell can pass while some pages fail (Andrew's decision). isitagentready gives one answer per URL and no verdict for the site, so for a page rule its cell shows the worst answer across `urls` with the same count. For a site rule, isitagentready's answers across `urls` are reported once; if they differ, the worst is used and the row says so. When every failing scanner failed only pages that no passing scanner passed, for example afdocs on pages other than the submitted URL, the row is marked "scope difference", not disagreement. Every output labels each scanner column with its scope.

(All of the above are Claude's calls, except where marked.)

### Scanner detail kept as it is

Phase 3 deletes the current reports, so nothing they show may be lost (Claude's call). Beside the consolidated rows, the JSON report carries each scanner's raw result untouched, and the scorecard ends with one detail section per scanner for what has no place in the consolidated table:

- afdocs: per-section scores, the failing pages per check (capped in the scorecard, uncapped in a separate file) and afdocs' own fix suggestions;
- isitagentready: the requirements for the next level, with their spec and skill links;
- isagentready: the weighted category scores.

### Outputs

| Output | Content |
| --- | --- |
| `report.json` | Versioned schema: target, time, tool version, each scanner's native headline and availability, the URLs that did not answer, the consolidated rows, the unmapped rows, the tally |
| `scorecard.md` | How many rules fail in how many jobs, the tally, a headline line per scanner and a table of the jobs to fix first. Below that, in collapsed sections: the failing rules of each job with links, warnings, disagreements, one table of rows grouped by category with one column per scanner, the pages to fix and each scanner's detail |
| `report.html` | The same results as one page that opens in a browser, with no script and no request: see [the readable report design](issue-008-20261229-readable-report-design.md) |
| `badge.svg` | Label "agent ready" and the consolidated tally of passing rules over applicable rules, colored by whether any rule fails (Claude's call, since phase 1 has no blended score) |

The action also sets outputs for the file paths (`report-html` for `report.html`), the tally and each scanner's native headline. Publishing the badge or keeping the JSON is the caller's job.

A caller can take a deliberate failure out of the tally, the badge and `fail-on` with an accept file: see [the accept list design](issue-003-20261229-accept-list-design.md).

### Action inputs (Claude's calls; the builder may refine names)

- `urls` (required): one URL or a short list. The first entry is the primary URL. The list is capped at about ten, and calls to a hosted scanner are spaced out.
- `scanners`: which to run; default all three (Andrew's decision). The run log and the README name every service the URLs are sent to.
- `fail-on`: `none` (default, report only, as the workflows behave today) or `fail` (exit non-zero when any consolidated rule fails). An unavailable scanner never fails the run.
- `output-dir`: where the files go.
- `afdocs-config`: an afdocs config file (pages and options) passed to the afdocs adapter. afdocs is used as a library, so options such as the parity exclusions go in this file's `options` block, not in command-line arguments. The file is the caller's own input: one that is missing or malformed stops the run before any URL is sent ([ADR 0006](../adrs/0006-input-errors-stop-the-run.md)).

### CLI

The same entry point as a command: `agentic-rollcall scan <url>` with flags matching the inputs, printing the top of the scorecard and writing the files. In phase 1 it runs from a clone of the repo. Publishing it to npm for `npx` use is part of phase 2 (Claude's call).

### Project site

The Zonekeeper site template in `site/`, deployed to GitHub Pages at `agentic-rollcall.andrewconnell.com`, with the same test, deploy and monitor workflows as the other project sites and excluded from releases. The DNS record is added through the DNS configuration in the author's site repository. The new repo scans its own project site with its own action, which is also its end-to-end test (Claude's call).

## Phases

1. **Action and CLI.** Create `andrewconnell/agentic-rollcall`, the three adapters, the catalog, consolidation, the three outputs, tests, the canary, the README. Ends with a first `0.x` release run by hand against a public site.
1. **Site and Marketplace.** The project site, the DNS record, the Marketplace listing, the npm publish of the CLI. Before the listing, read the terms of isitagentready.com and isagentready.com for automated use by third parties; a scanner whose terms require it becomes opt-in.
1. **Adoption.** In the author's site repository, replace its own scan scripts, jq reports and scheduled workflows with the action pinned by SHA, keeping the weekly and monthly cadences and the afdocs page list. In `purge-or-keep`, `zonekeeper` and `slingshot`, replace `site-agent-checks.yml` and the copied scan scripts. Update each repo's docs and `actions.lock`.

Each phase gets its own plan. The first plan covers phase 1 only. Its first step is creating the public repo and applying its one-time settings (ruleset with signed commits, release-please credentials, later Pages); Andrew confirms that step when it is reached, and does by hand whatever needs his account. Work in the new repo is tracked by issues in that repo once it exists.

The monthly full afdocs run in the author's site repository takes many minutes and tests every sitemap URL; in phase 3 it runs with `scanners: afdocs` only, and the weekly run uses all three (Claude's call).

## Left to the builder

- The catalog file format and schema, the canonical rule ids and categories, the first full mapping of each scanner's checks, and which isitagentready checks vary by page (found by scanning a few page types).
- Whether afdocs is imported and bundled or started as a pinned child process, depending on what bundles cleanly into the action's `dist/`.
- Polling intervals, timeouts and retry rules per adapter, within each service's stated limits.
- The exact JSON report schema, the scorecard layout and the badge drawing.
- Test strategy: recorded scanner responses as fixtures for adapters and consolidation; live calls only in the canary and the self-scan.
- Which workflows and guards to copy from `purge-or-keep` unchanged.
