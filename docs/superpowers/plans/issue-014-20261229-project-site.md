# Project Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the one-page project site at `https://agentic-rollcall.andrewconnell.com/`, deployed from `site/` and scanned by this repo's own action.

**Architecture:** `site/` is a copy of `purge-or-keep`'s site package with new content, no scan scripts, and the Ahrefs key read from the environment. Part A (one PR) adds the site, its tests and `test-site.yml`. Part B (a second PR, after the one-time setup) adds the deploy, scan and monitor workflows.

**Tech Stack:** Vite, React, Tailwind CSS, Vitest, Playwright (versions as the template pins them), GitHub Pages, GitHub Actions.

**Spec:** [`docs/specs/issue-014-20261229-project-site-design.md`](../../specs/issue-014-20261229-project-site-design.md)

## Global Constraints

- Template source: `origin/main` of `andrewconnell/purge-or-keep` at `c8d6729`. Export with `git -C /Users/ac/repos/purge-or-keep archive c8d6729 <paths> | tar -x -C <dir>`, never from its working tree, which is behind.
- Site URL `https://agentic-rollcall.andrewconnell.com/`, product name `Rollcall for Agent Readiness`, headline `Three scanners. One list of what to fix.`
- No reference to a private repository's contents, and no account id or key, in any tracked file. The Ahrefs key exists only in the repository variable `AHREFS_ANALYTICS_ID`. Tests use `test-ahrefs-key`.
- No Marketplace or npm link or claim: neither listing exists.
- No exact count of checks or rules on the page or in docs.
- TypeScript only. Prose is unwrapped, one line per paragraph, with ordered lists numbered `1.` throughout. Code comments and commit messages wrap at 72.
- Third-party actions are pinned to a full SHA with the tag as a comment, copied from an existing step.
- Commit and PR titles: at most 50 characters, a non-bumping type (`docs`, `ci`, `test`, `build`), body in lowercase bullets, footer `related #14` and the `Co-Authored-By` line. Only the last PR may use `closes #14`.
- Nothing is pushed, merged, or changed in GitHub or Cloudflare settings without Andrew's go-ahead.

## Review Focus

1. A build with `SITE_ANALYTICS=on` and no `AHREFS_ANALYTICS_ID`: it succeeds, with no tag and no privacy note (Task 1).
1. A malformed `AHREFS_ANALYTICS_ID`: the build fails and names the variable, not `site.yml` (Task 1).
1. The deploy workflow run in a fork: no analytics in the page (Task 5).
1. The live scan reports failing rules: the job and the deploy stay green, and the report is still uploaded (Task 5).
1. The monitor finds a failure: the issue it opens carries this repo's `bug` label, not the template's `type:bug` (Task 6).

---

## Part A: the site (branch `issue-014-project-site`)

### Task 1: Import the template and read the Ahrefs key from the environment

**Files:**
- Create: `site/` from the template, without `site/scripts/`, `site/content/images/*`, `site/e2e/*-snapshots/`, `site/tools/monitor.mts`, `site/tools/monitor/` and `site/test/monitor.test.ts` (the monitor comes in Task 6)
- Modify: `site/package.json`, `site/src/content/load.ts`, `site/tools/test-visual/lib.mts`, `site/test/analytics-config.test.ts`, `site/test/tools.test.ts`, `site/e2e/analytics.spec.ts`, `.gitignore`

**Interfaces:**
- Produces: `interface AnalyticsEnv { on: boolean; ahrefsKey?: string }`; `analyticsEnv(env: Record<string, string | undefined>): AnalyticsEnv`; `analyticsTestEnv()` also returns `AHREFS_ANALYTICS_ID: "test-ahrefs-key"`. The `analytics` block of `site.yml` holds only `privacyNote`.

- [ ] **Step 1: Import.** Set the package name to `agentic-rollcall-site`, its description to `The one-page project site for Rollcall for Agent Readiness.`, and remove both `verify:*` scripts. Add `site/dist/`, `site/node_modules/`, `site/.build/` and `site/test-results/` to the root `.gitignore`. Run `npm install` in `site/`.
- [ ] **Step 2: Rewrite the failing tests** in `analytics-config.test.ts`. Keep the template's tag, escaping and note tests, on `{ on: true, ahrefsKey: "test-ahrefs-key" }`.

```ts
expect(analyticsEnv({})).toEqual({ on: false });
expect(analyticsEnv({ SITE_ANALYTICS: "true", AHREFS_ANALYTICS_ID: "test-ahrefs-key" }).on).toBe(false);
expect(analyticsEnv({ SITE_ANALYTICS: "on", AHREFS_ANALYTICS_ID: " test-ahrefs-key\n" })).toEqual({ on: true, ahrefsKey: "test-ahrefs-key" });
// GitHub passes an unset variable as an empty string
expect(analyticsEnv({ SITE_ANALYTICS: "on", AHREFS_ANALYTICS_ID: "" })).toEqual({ on: true });
expect(loadSite({ root: SITE_ROOT, analytics: { on: true } }).content.analytics).toBeUndefined();
expect(() => loadSite({ root: SITE_ROOT, analytics: { on: true, ahrefsKey: 'abc"defgh' } })).toThrow(/AHREFS_ANALYTICS_ID must be an Ahrefs data key/);
// ahrefsKey in site.yml is now an unknown key
expect(() => load(withKeyInYaml.root)).toThrow(/analytics has unknown key: ahrefsKey/);
```

- [ ] **Step 3: Run** `npx vitest run test/analytics-config.test.ts` in `site/`. Expected: FAIL.
- [ ] **Step 4: Implement** in `load.ts`, keeping the template's key pattern `/^[A-Za-z0-9+/=_-]{8,128}$/`. Update `analyticsTestEnv`, `tools.test.ts` and `analytics.spec.ts` to the placeholder key, and the comments that say the key is in `site.yml`.
- [ ] **Step 5: Run** the same test. Expected: PASS. Other suites still fail on the old content until Task 3.
- [ ] **Step 6: Commit** `build: import the project site template`.

### Task 2: A sample scorecard and its screenshot

**Files:**
- Create: `scripts/sample-scorecard.mts`, `scripts/sample-scorecard.test.mts`, `site/tools/scorecard-image.mts`, `site/content/images/scorecard-light.png`, `site/content/images/scorecard-dark.png`
- Modify: `site/package.json` (script `scorecard-image`, exact devDependency `github-markdown-css`)

**Interfaces:**
- Consumes: `consolidate`, `renderScorecard`, `loadCatalog`, `ScannerRun` from `src/`.
- Produces: `sampleScorecard(): string`. As a CLI the file prints it. `node scripts/sample-scorecard.mts | npm --prefix site run --silent scorecard-image` writes both images, so the retake after #8 is one command.

- [ ] **Step 1: Write the failing test.**

```ts
const markdown = sampleScorecard();
assert.equal(markdown, sampleScorecard());            // fixed date and version
assert.match(markdown, /### Fix first/);
for (const name of ['IsItAgentReady', 'IsAgentReady', 'afdocs']) assert.ok(markdown.includes(name));
const hosts = [...markdown.matchAll(/https?:\/\/([\w.-]+)/g)].map((m) => m[1]!);
assert.ok(hosts.includes('example.com'));
assert.doesNotMatch(markdown, /andrewconnell\.com/);
```

- [ ] **Step 2: Run** `node --test scripts/sample-scorecard.test.mts`. Expected: FAIL.
- [ ] **Step 3: Implement** `sampleScorecard` from three available runs for `https://example.com/`, using real check ids from the catalog and messages written for the sample, never a scanner's prose. Include passes, a warning, at least two failures of different severity and one disagreement.
- [ ] **Step 4: Implement** `scorecard-image.mts`: read markdown from stdin, render it with `gh api markdown -f mode=gfm -F text=@-`, wrap it in `github-markdown-css` for each theme, and capture the title through the end of **Fix first** with `playwright-core` at 2x and 960 CSS pixels wide. Both files must have the same size.
- [ ] **Step 5: Run** the test, `npm run typecheck:scripts` and the pipeline. Expected: PASS, and two PNGs. Look at both images.
- [ ] **Step 6: Commit** `docs: add a sample scorecard for the site`.

### Task 3: Content, facts test and artwork

**Files:**
- Modify: `site/content/site.yml`, `site/content/sections/{how-it-works,features,quick-start}.md`, `site/content/llms.txt`, `site/public/favicon.svg`, `site/public/social.png`, `site/tools/social-image.mts`, `site/tools/social-art.svg`
- Rewrite: `site/test/facts.test.ts`
- Modify: every test in `site/src`, `site/test` and `site/e2e` that quotes the old product
- Create: `docs/site.md`

**Interfaces:**
- Produces: `docs/site.md#analytics`, which the privacy note links to.

- [ ] **Step 1: Write the failing facts test.** Keep the template's generic checks (action inputs, release in every `uses:` line, repo files and README anchors exist, license, `llms.txt` shape). Replace the rest with:

```ts
it("shows the example workflow, with one URL", …)       // the quick start's YAML, parsed, has the triggers, permissions, timeout and upload step of examples/weekly-scan.yml
it("names every host that receives a URL", …)           // for isitagentready.com and isagentready.com: in README's "Where your URLs are sent", in the quick start and in llms.txt
it("warns that isagentready.com may list the site", …)  // README, quick start and llms.txt each match /public rankings|publicly/
it("says how to keep a scan local", …)                  // `scanners: afdocs` in README, features and llms.txt
it("claims no Marketplace or npm listing", …)           // no /marketplace|npmjs|npx/i in content, meta or llms
it("has no used-on section", …)                         // content.usedOn is undefined
it("keeps the agent's approvals", …)                    // llms has "Do not do any of these without separate, explicit approval" and says to stop if the human does not accept the third-party services
```

- [ ] **Step 2: Run** `npm test` in `site/`. Expected: FAIL.
- [ ] **Step 3: Write `site.yml`.** Title `Rollcall for Agent Readiness: one report from three scanners`. Description: "A GitHub Action and CLI that runs three agent-readiness scanners against your site and writes one report. Checks that mean the same thing share a row, so each problem is listed once." Workflow line `uses: andrewconnell/agentic-rollcall@{{version}}`. Actions, announcement, sponsor link, author, theme and content signal as in the template. `operatingSystem: GitHub Actions, Node.js`. Footer: GitHub, setup guide, agent runbook, security policy, license. Agent prompt: "Read {{url}}llms.txt and follow it to add a weekly agent-readiness scan of https://example.com to this repo." No `usedOn`.
- [ ] **Step 4: Write the sections** with this copy.

| Section | Item | Text |
| --- | --- | --- |
| How it works: "From three reports to one list" | Scan your site | Three scanners check it: isitagentready.com, isagentready.com and afdocs. |
| | Match the checks | A rule catalog puts checks that mean the same thing in one row. |
| | Take one verdict per rule | A rule takes the worst verdict any scanner gave it. Each scanner's own verdict stays beside it. |
| | Fix what matters first | The scorecard lists failing rules by severity, with what each scanner found. |
| Features: "Nothing made up, nothing hidden" | Every verdict is a scanner's (`shield`) | It runs no checks of its own. |
| | No blended score (`layers`) | Each scanner's score stays its own. You get a count of rules that pass, warn and fail. |
| | Disagreements are shown (`radar`) | When one scanner passes a rule and another fails it, the report says so. |
| | Accept a failure you chose (`book`) | List the rule with your reason, and it stops counting. The verdicts stay in the report. |
| | No secrets (`lock`) | One step with a URL. No account and no token. |
| | Keep a scan local (`bolt`) | Set `scanners: afdocs`, and no URL goes to a scanning service. |

  Quick start steps: (1) know where your URLs go: both hosted scanners receive them, isagentready.com keeps public rankings, and `scanners: afdocs` keeps the scan local; (2) add `.github/workflows/agent-readiness.yml`, with the full workflow as the code block, and pin the action to the release's commit SHA; (3) run it from the Actions tab and start with **Fix first** in the job summary; (4) to fail the run on a failing rule, set `fail-on: fail`, and accept the failures you chose.
- [ ] **Step 5: Write `llms.txt`** with the template's headings where they apply: scope (site URL, public or not, third parties accepted, existing scan workflow), prerequisites (`gh auth status`, clean tree), resolve the release SHA with `gh api repos/andrewconnell/agentic-rollcall/commits/{{version}} --jq .sha`, add the workflow on branch `agentic-rollcall`, open the pull request, hand back. If the human does not accept the third-party services, offer `scanners: afdocs`, otherwise stop.
- [ ] **Step 6: Draw the artwork:** a rounded square with three check rows joining one line, in the template's palette, for the favicon, the mark in `social-image.mts` and `social-art.svg`. Run `npm run social-image` twice and confirm the bytes match.
- [ ] **Step 7: Adapt `docs/site.md`** from the template: this repo's names, the sample scorecard command, and `AHREFS_ANALYTICS_ID`. Leave out the scan scripts. Describe only the workflows Part A adds.
- [ ] **Step 8: Run** `npm run typecheck`, `npm test`, `npm run build` in `site/`, then `git grep -niE 'purge|hugo|cloudflare|CLOUDFLARE_' -- site docs/site.md`. Expected: all pass, and the grep finds only the template credit, the companion's name and the head comment's pattern credit.
- [ ] **Step 9: Commit** `docs: write the project site content`.

### Task 4: Visual baselines, CI and repo wiring

**Files:**
- Create: `.github/workflows/test-site.yml`, `site/e2e/visual.spec.ts-snapshots/*`, `scripts/site-wiring.test.mts`
- Modify: `release-please-config.json`, `.github/dependabot.yml`, `.github/workflows/actions.lock`, `CLAUDE.md`, `docs/build-code-release.md`

- [ ] **Step 1: Write the failing test** `scripts/site-wiring.test.mts`.

```ts
assert.ok(releaseConfig.packages['.']['exclude-paths'].includes('site'));
assert.ok(dependabot.updates.some((u) => u['package-ecosystem'] === 'npm' && u.directory === '/site'));
// the facts test reads these, so a change to one must run it
for (const path of ['site/**', 'package.json', 'README.md', 'action.yml', 'examples/**']) assert.ok(testSite.on.pull_request.paths.includes(path));
// no key in the tree: only the workflow variable
assert.doesNotMatch(read('site/content/site.yml'), /ahrefsKey/);
```

- [ ] **Step 2: Run** `node --test scripts/site-wiring.test.mts`. Expected: FAIL.
- [ ] **Step 3: Implement** the config and copy `test-site.yml` from the template, adding `examples/**` to both path lists. Run `npm run actions:lock`.
- [ ] **Step 4: Take the baselines.** Run `npx playwright install chromium` and `npm run test:visual:update` in `site/`, look at every PNG in both themes and both widths, then run `npm run test:visual`. Expected: PASS on darwin and linux, axe included.
- [ ] **Step 5: Update the docs.** `CLAUDE.md` (structure, commands, CI) and `docs/build-code-release.md` (tests table, release exclusions). Neither says the site is deployed yet.
- [ ] **Step 6: Run everything:** at the root `npm run typecheck`, `npm run test:coverage`, `npm run typecheck:scripts`, `npm run test:scripts`, `npm run lint:workflows`, `npm run lint:workflows:security`, `npm run actions:lock:verify`, and `npm run build` with no change in `dist/`.
- [ ] **Step 7: Commit** `ci: test the project site`. Delete this plan in a last commit, after copying it to the Part B branch, and ask Andrew before pushing and opening the PR `docs: add the project site`.

---

## One-time setup (Andrew, between the two PRs)

1. Prepare the DNS change in the site repository, in its own worktree and under that repository's rules: a DNS-only CNAME `agentic-rollcall` to `andrewconnell.github.io` and the matching `_index._agents.agentic-rollcall` record, as for the other project sites. Ask Andrew for the issue to file it under. Andrew approves and releases it.
1. Andrew sets Pages to **GitHub Actions** with the custom domain `agentic-rollcall.andrewconnell.com`, sets `AHREFS_ANALYTICS_ID`, and turns on **Enforce HTTPS** once the certificate is issued.

## Part B: deploy, scan, monitor (branch `issue-014-site-deploy`, from `main` after Part A merges)

### Task 5: Deploy and scan

**Files:**
- Create: `.github/workflows/site-pages.yml`, `.github/workflows/site-agent-checks.yml`
- Modify: `scripts/site-wiring.test.mts`, `.github/workflows/actions.lock`

- [ ] **Step 1: Add failing tests.**

```ts
const build = pages.jobs.build.steps.find((s) => s.env?.SITE_ANALYTICS)!;
assert.equal(build.env!.SITE_ANALYTICS, "${{ github.repository == 'andrewconnell/agentic-rollcall' && 'on' || 'off' }}");
assert.equal(build.env!.AHREFS_ANALYTICS_ID, '${{ vars.AHREFS_ANALYTICS_ID }}');
assert.equal(pages.jobs['agent-checks'].uses, './.github/workflows/site-agent-checks.yml');
assert.equal(pages.jobs['agent-checks'].needs, 'deploy');
const scan = checks.jobs.scan.steps.find((s) => s.uses === './')!;
assert.ok(!('fail-on' in scan.with!));                 // findings never fail the run
assert.equal(checks.jobs.scan['timeout-minutes'], 60); // afdocs alone is given 45
assert.equal(checks.jobs.scan.steps.at(-1)!.if, 'always()');
assert.deepEqual(checks.permissions, { contents: 'read' });
```

- [ ] **Step 2: Run** the test. Expected: FAIL.
- [ ] **Step 3: Implement.** Copy `site-pages.yml` with the env above. Write `site-agent-checks.yml` with the template's triggers and `url` input, and one job `scan`: checkout, setup Node, `uses: ./` with `urls`, then upload `agentic-rollcall/` as the artifact `agentic-rollcall`. Run `npm run actions:lock`.
- [ ] **Step 4: Run** the test, both workflow linters and `npm run actions:lock:verify`. Expected: PASS.
- [ ] **Step 5: Commit** `ci: deploy and scan the project site`.

### Task 6: Monitor and docs

**Files:**
- Create: `.github/workflows/site-monitor.yml`, `site/tools/monitor.mts`, `site/tools/monitor/lib.mts`, `site/test/monitor.test.ts`
- Modify: `docs/site.md`, `docs/build-code-release.md`, `CLAUDE.md`, `.github/workflows/actions.lock`

- [ ] **Step 1: Import the test**, set its URLs to this site, and add `expect(ISSUE_LABEL).toBe("bug")`. Run it. Expected: FAIL.
- [ ] **Step 2: Import the monitor** with `DEFAULT_URL` set to this site, `ISSUE_LABEL = "bug"` and the user agent `agentic-rollcall-site-monitor`, and copy the workflow. Run the test. Expected: PASS.
- [ ] **Step 3: Update the docs** for the deploy, scan and monitor, and the one-time Pages settings. `CLAUDE.md` and `build-code-release.md` no longer say that nothing is deployed.
- [ ] **Step 4: Run** the full list from Task 4, Step 6, and the site's `typecheck`, `test` and `build`. Commit `ci: monitor the project site`. Delete the plan, and ask Andrew before pushing and opening the PR `ci: deploy the project site`.

### Task 7: Go live (after Part B merges and the site answers)

- [ ] **Step 1: Verify the live site:** `node site/tools/monitor.mts` passes, the deploy run's scan has a scorecard in its job summary, and the page carries the Ahrefs tag.
- [ ] **Step 2: On a branch `issue-014-site-links`,** link the site from `README.md` and set `homepage` in `package.json` to it. Run the root checks. Open the PR `docs: link the project site` with `closes #14`, after Andrew's go-ahead.
- [ ] **Step 3: With Andrew's go-ahead,** set the repository homepage with `gh repo edit --homepage https://agentic-rollcall.andrewconnell.com/`.
- [ ] **Step 4: ADR check:** offer Andrew any candidates, such as the site being scanned by the working copy of the action.
