# New rules from the Ahrefs AI Discoverability issues Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cover what the "AI Discoverability" issues of an Ahrefs Site Audit look for: name the catalog rule that already asks for the same fix, add a rule with a check where the pages show the answer, and add a `hosted` rule where only stored data does.

**Architecture:** The catalog gains its first `hosted` rules and one new job. Each rule that can be judged from the pages lands in the same commit as its check in `src/rules/`. Shared readers go in `src/own/`: dates, indexing directives, the rules of one crawler in `robots.txt`, and whether a page is a listing. The fetcher gains one number, how long a server took to start its answer.

**Tech Stack:** TypeScript (erasable syntax, `strict`), Node 24, Vitest with the 100% coverage gate, `node-html-parser`, `node:perf_hooks`, esbuild bundles in `dist/`. No new dependency.

**Spec:** [`docs/specs/issue-044-20261230-own-scanner-design.md`](../../specs/issue-044-20261230-own-scanner-design.md). This plan is the "Then the new rules" part of step 2 of its "Steps" ([#50](https://github.com/andrewconnell/agentic-rollcall/issues/50), epic [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)). In the repository it is `docs/superpowers/plans/issue-050-20261231-ahrefs-rules.md`.

## Global Constraints

- Never open or copy from `github.com/isagentready/isagentready`. Never copy text from Ahrefs. The issue names in the table below are facts about what Ahrefs checks. They stay in this plan, and no title, description or message shares a run of four or more words with one.
- No rule gets an `ahrefs` key in `checks`, and no title, description or message names Ahrefs. The cross-reference belongs to #52. Every new rule has `"checks": {}`.
- The rule's `description` in `catalog/rules.json` is what a site owner is held to. Code, table and description must agree.
- A false `fail` is worse than a false `pass`. When the evidence is ambiguous, the verdict is `warn`, `pass` or `skip`, as the tables say.
- A rejected request, status 429, status 500 or above, or a file over 5 MB gives `error`, by throwing. The exception is written in Task 4: one unread page of several in `ai-crawler-response-time`.
- Requests go only through `ctx.fetcher`. Its limits stay: 4 at once, 100 ms between requests to one host, 20 seconds, 5 MB, 10 redirects. Every request is a GET.
- Every walk over a page, a JSON value or `robots.txt` is iterative and linear in its size. No check climbs `parentNode` in a loop for each element. The page `'<div>'.repeat(100_000)` in `test/rules/page-checks.test.ts` must stay fast. No regular expression may backtrack over a hostile body.
- `any` only with a `// reason:` comment. Parsed JSON is `unknown` and is narrowed with `isObject` from `src/adapters/shared.ts`.
- Relative imports name the `.ts` file. `npm run test:coverage` stays at 100%.
- Register each check in `CHECKS` in `src/rules/index.ts`. Add each check that judges pages to the list in `test/rules/page-checks.test.ts`, in the order of `CHECKS`.
- A rule with `reach` `local` or `public` is added in the commit that adds its check. So `scripts/unchecked-rules.txt` never changes in this plan, and the tests in `test/catalog.test.ts` that ask for a check of every such rule stay green at every commit. `hosted` rules are never in that file: its guard asks only about `local` and `public`.
- `schemaVersion: 1` and the default of `scanners` do not change. Every new catalog rule adds a row in aggregate mode. "What changes in aggregate mode" below says which snapshot changes are expected. Any other change to `test/fixtures/report.json` or to an aggregate snapshot is a fault.
- `README.md` lists no thresholds and no counts of rules.
- After any change under `src/` or `catalog/`: `npm run build`, and commit `dist/` with it.
- Commit messages are Conventional Commits with the footer `related #50`. Ordered lists in markdown use `1.` for every item.
- The branch is stacked on the work of #46 to #49. This plan uses three things that #47 and #48 plan: `evenly` (`src/own/links.ts`), `perRun` (`src/own/check.ts`), and a `Deps` with `lookup`. Look at the code first. Where a signature differs, keep the existing one. Where a helper is missing, add it with the signature given here.
- Work is committed on the branch that is checked out for #50.
- Out of scope: `ahrefs` keys and add-ons (#52), fix prompts and fix entries, browser rendering, a change to an existing rule's verdicts.

## Review Focus

- **A page that shows related posts or features as cards but is no listing,** such as a post at `/category/news/my-post`, a landing page with six feature boxes, or an article with a "read next" grid. `listing-structured-data` may not fail any of them. (Tasks 2 and 3)
- **A slow measurement that the scanner itself caused:** the parser keeps the thread busy, requests wait in the queue, and the page checks load the server at the same time. The time must leave the first two out, and the verdict never goes past `warn`. (Tasks 2 and 4)
- **An old article that is still right,** a news archive, and an article whose only new date is a mention in its text. None may fail `content-refreshed`, and news is not judged. (Task 3)
- **`Disallow` rules that keep every crawler, Googlebot included, from a page** that the owner put in the list, such as `/cart`. That is no choice against AI, and gives `warn`, not `fail`. (Task 4)
- **A caller of aggregate mode.** New rows appear there without a cell. They may not fail a run, change the badge, add a job to "Fix first", or change any other row. (Tasks 1, 3 and 4)

---

## The 18 issues

| Ahrefs issue | Importance | Decision | Rule |
| --- | --- | --- | --- |
| Article page missing Article schema | Notice | Already a rule | `structured-data-page-type` |
| Article page missing machine-readable dates | Notice | Already a rule | `content-dates` |
| Category page missing ItemList schema | Notice | New rule with a check, `local` | `listing-structured-data` |
| Changed pages not submitted to IndexNow | Notice | New rule, `hosted` | `indexnow-submissions` |
| Cited content not refreshed in 12+ months | Warning | Same fix as the next row, so one new rule | `content-refreshed` |
| Content not refreshed in 12+ months | Notice | New rule with a check, `local` | `content-refreshed` |
| Date modified missing or not updated after content change | Notice | New rule, `hosted` | `modified-date-accurate` |
| FAQ page missing FAQPage schema | Notice | Already a rule | `faq-structured-data` |
| Inconsistent AI training bot policy | Notice | New rule with a check, `local` | `training-policy-consistent` |
| Indexable page blocked from all AI search bots | Warning | New rule with a check, `local` | `pages-open-to-ai-search` |
| Main content requires JavaScript rendering | Warning | Already a rule | `server-rendered-content` |
| Organization schema missing or incomplete | Notice | Already a rule | `site-identity` |
| Page lost AI citations | Warning | New rule, `hosted` | `ai-citations-kept` |
| Page not cited in AI answers | Notice | New rule, `hosted` | `ai-citations` |
| Page size exceeds 2 MB crawl limit | Error | Already a rule | `html-download-size` |
| Product page missing Product schema | Warning | Already a rule | `structured-data-page-type` |
| Similar AI-generated content | Warning | New rule, `hosted` | `content-distinct` |
| Slow server response for AI crawlers | Warning | New rule with a check, `public` | `ai-crawler-response-time` |

Why, where the choice is not plain:

- **Cited and uncited old content are one rule.** Revising the page turns both green, which is the test in `docs/catalog.md`. Which pages are cited only says what to do first. That is what an add-on's finding can add later.
- **The missing modified date is not judged locally.** An article that was never changed rightly has no modified date. Only an earlier copy shows that one is missing. `content-dates` already asks for a date of either kind.
- **`training-policy-consistent` is not `training-crawler-policy`.** A file that blocks `GPTBot` and forgets `CCBot` passes the second and fails the point of the first.
- **`pages-open-to-ai-search` is not `ai-crawlers-allowed`.** That rule judges the address `/` alone. `Disallow: /blog` passes it and shuts out every post. The fixes are different lines. So that one line is not reported twice, the new check leaves a crawler that may not fetch `/` to the existing rule.
- **An incomplete Organization stays with `site-identity`.** Publishing a complete one turns that rule green. The rule asks for the name only. What else is "complete" has no standard behind it.
- **2 MB needs no new rule.** `html-download-size` already warns from 1,000,000 bytes, and shrinking the document fixes both. Its verdicts do not change.
- **Lost citations and no citations are two rules.** A page that lost some of its citations and kept others passes the one and not the other.

## The new rules

Paste these as they are. `references` that are empty are so because no standard governs the rule.

### With a check

Place in `catalog/rules.json`: after `faq-structured-data`.

```json
{
  "id": "listing-structured-data",
  "title": "Listing pages describe their list",
  "description": "A category, tag or collection page gives its entries as a schema.org ItemList, so a machine gets the set without reading the layout. Rollcall's own check also accepts an OfferCatalog, or a CollectionPage or Blog that names at least 2 entries. A page counts as a listing when its address or its content system marks it as one and it also shows at least 5 cards, each with a heading and a link of its own. A listing that only its address marks, an empty list, and marked-up entries without a list give a warning.",
  "category": "content",
  "job": "structured-data",
  "severity": "medium",
  "scope": "site",
  "references": ["https://schema.org/ItemList"],
  "profiles": ["content", "ecommerce"],
  "reach": "local",
  "judges": "page",
  "checks": {}
}
```

Place: after `content-dates`.

```json
{
  "id": "content-refreshed",
  "title": "Articles are kept up to date",
  "description": "An article was published or revised within the last 12 months, so an agent does not repeat what no longer holds. Rollcall's own check takes the newest date that the article states for machines. It warns, and never fails, when that date is more than 366 days old, because some texts stay true. News, scholarly articles and reports are not judged, as they belong to their date.",
  "category": "content",
  "job": "content-upkeep",
  "severity": "medium",
  "scope": "site",
  "references": ["https://schema.org/dateModified"],
  "profiles": ["content", "docs"],
  "reach": "local",
  "judges": "page",
  "checks": {}
}
```

Place: after `ai-crawlers-allowed`.

```json
{
  "id": "pages-open-to-ai-search",
  "title": "robots.txt opens each public page to AI search",
  "description": "A page that search engines may list can also be fetched by the crawlers that AI search and assistants use. Rollcall's own check reads the robots.txt rules for the address of each page. It fails a page that all of those crawlers are kept from while Googlebot is let in, and warns when only some are, or when Googlebot is kept out too. A page marked noindex, or one that names another address as its canonical one, is not judged. A crawler that may not fetch the root of the site is left to the rule ai-crawlers-allowed.",
  "category": "access",
  "job": "crawler-access",
  "severity": "high",
  "scope": "site",
  "references": ["https://www.rfc-editor.org/rfc/rfc9309"],
  "profiles": ["content", "docs", "ecommerce", "app"],
  "reach": "local",
  "judges": "page",
  "checks": {}
}
```

Place: after `cache-headers`.

```json
{
  "id": "ai-crawler-response-time",
  "title": "The server answers AI crawlers quickly",
  "description": "A crawler that asks for a page sees the answer begin within 1.8 seconds, so it does not give up or read fewer pages. Rollcall's own check asks for up to 5 pages under the name of an AI crawler and takes the fastest of up to 3 tries for each. It warns, and never fails, when a page is slower, because the time also depends on where the scan runs.",
  "category": "access",
  "job": "server-responses",
  "severity": "medium",
  "scope": "site",
  "references": ["https://web.dev/articles/ttfb"],
  "profiles": ["content", "docs", "ecommerce", "app"],
  "reach": "public",
  "judges": "site",
  "checks": {}
}
```

Place: after `training-crawler-policy`.

```json
{
  "id": "training-policy-consistent",
  "title": "robots.txt treats training crawlers alike",
  "description": "The crawlers that collect model training data all get the same answer from robots.txt: either each may fetch the root of the site or none may. Rollcall's own check compares the training crawlers it knows. It warns, and never fails, when the answers differ, because an owner can mean it. Usage preferences and the shared training token are not compared, since they do not steer crawling.",
  "category": "trust",
  "job": "crawler-policy",
  "severity": "medium",
  "scope": "site",
  "references": ["https://www.rfc-editor.org/rfc/rfc9309"],
  "profiles": ["content", "docs", "ecommerce", "app"],
  "reach": "local",
  "judges": "site",
  "checks": {}
}
```

### Hosted, without a check

The new job goes in `jobs` after `site-pages`. No existing job fits: the others change a file, a header or a template once, and these rules ask for work on the texts for as long as the site lives.

```json
{ "id": "content-upkeep", "title": "Keep the published content current and useful" }
```

Place the first two after `pricing-page`, in this order.

```json
{
  "id": "ai-citations",
  "title": "AI answers cite the pages",
  "description": "Assistants that look things up on the web name the page as a source in what they answer. Only a service that collects such answers can tell.",
  "category": "discovery",
  "job": "content-upkeep",
  "severity": "medium",
  "scope": "site",
  "references": [],
  "profiles": ["content", "docs", "ecommerce", "app"],
  "reach": "hosted",
  "judges": "page",
  "checks": {}
}
```

```json
{
  "id": "ai-citations-kept",
  "title": "Pages stay a source for AI answers",
  "description": "A page that assistants used to name as a source is still named as often, so a drop is noticed while its cause can be found. Only a service that stores earlier answers can compare them.",
  "category": "discovery",
  "job": "content-upkeep",
  "severity": "medium",
  "scope": "site",
  "references": [],
  "profiles": ["content", "docs", "ecommerce", "app"],
  "reach": "hosted",
  "judges": "page",
  "checks": {}
}
```

Place: after `dns-aid`. It is `low` because only the search engines that take part in this protocol use it.

```json
{
  "id": "indexnow-submissions",
  "title": "Page changes are announced through IndexNow",
  "description": "When a page is added, changed or removed, the site sends its address to the search engines that take part in the IndexNow protocol. A visitor cannot see those messages. Only a service that knows both the changes and the messages can compare them.",
  "category": "discovery",
  "job": "content-upkeep",
  "severity": "low",
  "scope": "site",
  "references": ["https://www.indexnow.org/documentation"],
  "profiles": ["content", "docs", "ecommerce"],
  "reach": "hosted",
  "judges": "page",
  "checks": {}
}
```

Place both after `content-dates` in Task 1. Task 3 then puts `content-refreshed` between `content-dates` and `modified-date-accurate`.

```json
{
  "id": "modified-date-accurate",
  "title": "The modification date follows the content",
  "description": "A page whose content changes gets a new modification date in a form a machine can read, and the date stays as it is while the content does. Judging that takes an earlier copy of the page, which only a service with stored crawls has.",
  "category": "content",
  "job": "content-upkeep",
  "severity": "medium",
  "scope": "site",
  "references": ["https://schema.org/dateModified"],
  "profiles": ["content", "docs"],
  "reach": "hosted",
  "judges": "page",
  "checks": {}
}
```

```json
{
  "id": "content-distinct",
  "title": "Each page says something of its own",
  "description": "The text of a page is no near copy of another one, also when AI helped to write it. Only a service that has stored the text of many pages and compares them can judge this.",
  "category": "content",
  "job": "content-upkeep",
  "severity": "medium",
  "scope": "site",
  "references": [],
  "profiles": ["content", "ecommerce"],
  "reach": "hosted",
  "judges": "page",
  "checks": {}
}
```

`scope` is `site` for all ten: no other scanner has recorded an answer for them.

## What changes in aggregate mode

Read from the code, to be confirmed by the snapshots:

- `ruleRow` in `src/consolidate.ts` gives every catalog rule a row. No scanner maps the new ones, so `cells` is `{}`, `flag` is `null`, and `verdictOf([])` starts from `skip` and stays there.
- `tallyOf` counts the row under `skip`. `pass`, `warn`, `fail` and `applicable` do not change. So the badge, which reads `pass`/`applicable`, and `fail-on` do not change.
- `jobsOf` in `src/jobs.ts` takes failing rows only. The new job never shows, and the order of the others stays.
- **Scorecard:** the counts line and "All rules (n)" go up. The table under "All rules" gets one line per rule with its title and three empty cells, and its legend already says that an empty cell means that the scanner does not check the rule. The rows are in no other section: "Failing rules", "Warnings", "Scanners disagree" and "Pages to fix" stay.
- **HTML report:** the total of skipped rules and "All n rules" go up. In "All rules", the category gets one more ⚪ dot with the label `skipped`, and one more table row with empty cells, sorted with the other skipped ones.
- **Mixed run:** the same, with a `rollcall` cell where the own check ran. A `hosted` rule has none.
- **Catalog canary:** `catalogDrift` walks the ids in `checks`, so an empty `checks` is never stale.

The recorded report has 106 rules at the time of writing, 31 of them skipped. #47 to #49 add none. When the numbers differ at the start, add the same steps to what is there.

| After | Rules | Skipped | Where the rows are added |
| --- | --- | --- | --- |
| Task 1 | 111 | 36 | `discovery` 3, `content` 2 |
| Task 3 | 113 | 38 | `content` 2 |
| Task 4 | 116 | 41 | `access` 2, `trust` 1 |

Expected files: `test/fixtures/report.json` (new `rows` entries and `tally.skip`), `scorecard.md`, `scorecard-accepted.md` and `report.html` in `test/render/__snapshots__/`. `badge.svg` stays byte-identical. Run `npx vitest run -u` twice, as `docs/catalog.md` says: the first run writes `report.json`, the second renders from it. Then read `git diff test/`.

---

## File structure

| File | Responsibility |
| --- | --- |
| `catalog/rules.json` | The new rules and the job `content-upkeep` |
| `src/types.ts`, `src/run.ts` | `Deps` gains a clock that counts idle time only |
| `src/own/fetcher.ts` | `Fetched` gains `waited` |
| `src/own/robots.ts` | The crawlers that answer for a user, and the rules of one crawler read once |
| `src/own/indexing.ts` | Robots directives and the canonical address of a page |
| `src/own/dates.ts` | The dates an article states, moved from `content-dates.ts` |
| `src/own/page-kind.ts` | Gains `listing` |
| `src/rules/<rule-id>.ts` | One check per rule |
| `test/own/*`, `test/rules/*` | Tests, mirroring `src/` |

---

### Task 1: The hosted rules

**Files:**
- Modify: `catalog/rules.json`, `test/catalog.test.ts`, `test/render/report-fixture.ts`, `test/render/html.test.ts`, `test/render/scorecard.test.ts`, `docs/catalog.md`
- Regenerate: `test/fixtures/report.json`, the snapshots in `test/render/__snapshots__/`, `dist/`

**Interfaces:**
- Consumes: `loadCatalog`, `CHECKS`.
- Produces: the job id `content-upkeep` for Task 3, and the rule ids `ai-citations`, `ai-citations-kept`, `indexnow-submissions`, `modified-date-accurate`, `content-distinct`.

- **Own mode:** `selectRules` puts each of them under "Not checked" with the reason `hosted`, which the reports print as "needs a hosted service". No code changes for that.
- **The stand-in goes.** `OWN.notChecked` in `test/render/report-fixture.ts` uses `webmcp-tools` as a `hosted` rule, with a comment that no such rule exists yet. Replace it with `ai-citations` and delete the comment. `html.test.ts` and `scorecard.test.ts` name the same id in their expectation for "needs a hosted service": change it there too. `scorecard-own.md` and `report-own.html` then change in that one line each.
- **`docs/catalog.md`, section "What a hosted service would check":** replace the last two sentences, which say that no rule has the value yet. Say that the `hosted` rules in `catalog/rules.json` are the list of what such a service would check; that such a rule has no file in `src/rules/` and no line in `scripts/unchecked-rules.txt`; that its description says which stored data the verdict needs; and that own mode lists it under "Not checked". Give no count.

- [ ] **Step 1: Write failing tests** in `test/catalog.test.ts`, under `the bundled catalog`:
  - The ids of the rules with `reach` `hosted` are exactly the five above.
  - No `hosted` or `browser` rule is a key of `CHECKS`.
  - Every rule of the job `content-upkeep` has a `checks` without keys.
  - No title or description holds `ahrefs`, in any letter case, and no rule has the key `ahrefs` in `checks`. #52 removes the second half when it adds the keys, so put it in a test of its own with that note.
- [ ] **Step 2: Run `npx vitest run test/catalog.test.ts`.** Expected: the first test fails.
- [ ] **Step 3: Add the job and the five rules** at the places given above. Change the fixture, the two render tests and `docs/catalog.md`.
- [ ] **Step 4: Run `npx vitest run -u` twice,** then read `git diff test/`. Expected: only the changes that "What changes in aggregate mode" lists for Task 1, and the one line in each own-mode snapshot.
- [ ] **Step 5: Run `npm run typecheck && npx vitest run && npm run test:scripts`.** Expected: pass, with `scripts/unchecked-rules.txt` unchanged.
- [ ] **Step 6: `npm run build`, then commit** `feat: name the rules that only a hosted service can check`.

---

### Task 2: Shared readers

**Files:**
- Create: `src/own/dates.ts`, `src/own/indexing.ts`
- Modify: `src/types.ts`, `src/run.ts`, `src/own/fetcher.ts`, `src/own/robots.ts`, `src/own/page-kind.ts`, `src/rules/content-dates.ts`, `src/rules/indexing-allowed.ts`, `src/rules/ai-crawlers-allowed.ts`, `src/rules/bot-http-access.ts` (exports `BOT`), `test/rules/context.ts`, and every test that builds a `Deps` or a `Fetched` by hand (`rg -l 'startTimer:|truncated:' test`)
- Test: `test/own/dates.test.ts`, `test/own/indexing.test.ts`, `test/own/robots.test.ts`, `test/own/fetcher.test.ts`, `test/own/page-kind.test.ts`, `test/run.test.ts`

**Interfaces:**
- Consumes: `editorial`, `pageKind` (`src/own/page-kind.ts`); `ownElements` (`src/own/article.ts`); `sameUrl` (`src/consolidate.ts`).
- Produces:

```ts
// src/types.ts, in Deps
idle: () => number;          // milliseconds this thread has been idle so far; time spent on work is not in it

// src/own/fetcher.ts, in Fetched
waited: number;              // idle milliseconds from sending the final request to its headers

// src/own/robots.ts
export const ANSWERING_CRAWLERS: readonly string[];            // AI_CRAWLERS without TRAINING_CRAWLERS; moved from ai-crawlers-allowed.ts
export interface AgentRules { allow: string[]; disallow: string[] }
export function rulesFor(robots: Robots, agent: string): AgentRules;
export function allows(rules: AgentRules, path: string): boolean;

// src/own/indexing.ts
export interface Directives { place: string; value: string; names: string[] }
export function robotsDirectives(page: Page): Directives[];
export function notIndexable(page: Page): string | null;       // why search engines should not list this address, or null

// src/own/dates.ts
export interface Dated { place: string; value: string }
export function datesOf(root: HTMLElement, data: JsonLd): Dated[];
export function lastMoment(value: string): number | null;      // the end of the day or month, UTC, in ms; null for no valid date

// src/own/page-kind.ts
export interface Listing { why: string; sure: boolean }
export function listing(page: Page, data: JsonLd): Listing | null;

// test/rules/context.ts
// Answer gains `wait?: number`: the stubbed idle clock moves on by it when the request is made
```

**The time a server takes**

- `liveEnv` in `src/run.ts` sets `idle: () => performance.eventLoopUtilization().idle`, with `performance` from `node:perf_hooks`. Tried with Node 24: a server that answers after 500 ms gives 500 on a free thread, 200 when other work kept the thread busy for 300 ms of it, and 50 when it did for 1,500 ms. So the number leaves the scanner's own work out and can only be too small, which is the safe side.
- `follow` in `fetcher.ts` reads the clock just before `deps.fetch` and just after it resolves, for each hop. `waited` is the difference of the final hop. The queue, the pause and the redirects are not in it. The body is not either, because `fetch` resolves with the headers.
- `waited` is not rounded. Messages round it.

**robots.txt**

- `rulesFor` collects the `Allow` and `Disallow` values of the agent's own groups, else of the groups for `*`, as `isAllowed` does today. `allows` holds the longest-match rule and the exception for `/robots.txt`. `isAllowed(robots, agent, path)` becomes `allows(rulesFor(robots, agent), path)`, and its tests stay unchanged. The reason for the split: a page check asks about many paths, and must not search all groups for each.
- `ai-crawlers-allowed.ts` uses `ANSWERING_CRAWLERS` in place of its own `JUDGED`. Its messages do not change.

**Indexing**

- `robotsDirectives` holds what `indexing-allowed.ts` reads today: each `<meta>` whose name is `robots`, `googlebot`, `googlebot-news` or `bingbot`, in document order, then the `X-Robots-Tag` header when there is one. `place` is `<meta name="robots">` or `X-Robots-Tag`, `value` the text as served, `names` the directives in lower case, trimmed, without the name of a crawler in front. `indexing-allowed.ts` applies its pattern to `names`. Its tests stay unchanged.
- `notIndexable` gives a reason when a directive is `noindex` or `none`. Otherwise it takes the first `<link>` in the page whose `rel` words include `canonical`, in any letter case, and that has an `href` with text. When that address resolves against the final URL and is not the same page by `sameUrl`, the reason names it, cut with `cut`. An address that does not parse is ignored.

**Dates**

- `datesOf` and its helpers move from `content-dates.ts` without a change. `lastMoment` replaces `isDate`: it accepts the same values. `2026-03-05`, with or without a time, gives the last millisecond of that day, and `2026-03` that of the month. `content-dates.ts` asks `lastMoment(value) !== null`. Its tests stay unchanged.

**Kinds of page.** One sign never decides a kind. For the kinds that Ahrefs' issues name:

| Kind | How it is recognized | Where |
| --- | --- | --- |
| Article | As today: `editorial`, or `pageKind` `article` | `page-kind.ts`, no change |
| Product | As today: `pageKind` `product` | `page-kind.ts`, no change |
| FAQ | As today: questions under an FAQ heading, or a list of 3 | `faq-structured-data.ts`, no change, since no second check needs it |
| Listing | `listing`, below | `page-kind.ts`, new |

- `PageKind` does not gain a member. `structured-data-page-type` and the store signs of #49 switch on it, and a listing is neither.
- **`listing` needs a mark and cards.** It returns `null` for the root path (`atRoot`), when `pageKind` knows a kind, and when `editorial` gives a reason.
- **A sure mark** (`sure: true`), the first of:
  - The `class` words of `<body>` include `archive` and also `category`, `tag`, `post-type-archive` or a word that starts with `tax-`. WordPress writes these. `archive` with `author` or `date` alone is none.
  - They include `catalog-category-view` (Magento) or `template-collection` (Shopify themes).
  - A `<meta>` `og:type` is `product.group`.
- **A likely mark** (`sure: false`): in the path of the final URL, without a trailing `/page/<number>` and without empty segments, the segment before the last is, in lower case, `category`, `categories`, `collections`, `tag`, `tags`, `product-category` or `product-tag`. So `/category/news` and `/category/news/page/2` have it, and `/category`, `/category/news/my-post` and `/collections/shoes/products/x` do not.
- **Cards:** 5 or more elements of the same name (`li`, `article`, `div` or `section`) under one parent, each with an `<h2>` to `<h6>` under it and an address, and together with 5 or more different addresses.
  - The address of a card is the `<a href>` in or around its first heading, else its first `<a href>`. It counts when it resolves to the origin of the page and is not the page itself. The fragment is dropped.
  - The search looks under `<main>`, or `role="main"`, when there is one, else under `<body>`, else the root. It leaves out hidden elements, `<nav>` and `<aside>`. Outside `<main>` it also leaves out each `<header>` and `<footer>` whose parent is not an `<article>`.
  - It is one pass over `elements(...)` in reverse order. Each element hands what it holds (a heading, the address by its heading, its first address) to its parent once, so the pass is linear.
- `why` names the mark and the number of cards, such as `its body has the class category, and it shows 12 cards`.

- [ ] **Step 1: Write failing tests.**
  - `fetcher.test.ts`: with a stubbed `idle`, `waited` is the time of the final hop only, after a redirect with a time of its own; it leaves out the pause between two requests to one host. `run.test.ts`: `liveEnv` gives an `idle` that does not go back and that grows over a 50 ms sleep.
  - `robots.test.ts`: `rulesFor` for an agent with two groups, for one that falls back to `*`, and for one in an empty file; `allows` for a tie, for `/robots.txt`, and for `Allow: /$` with `Disallow: /`.
  - `indexing.test.ts`: `noindex` in a `<meta>`, in the header, and as `googlebot: noindex`; `none`; `nosnippet` alone is indexable; a canonical address that is relative, that is the page with a fragment, that is the page with a trailing slash, that is another page, and that does not parse; `rel="Canonical nofollow"`; two canonical links.
  - `dates.test.ts`: `lastMoment` of a day, a day with a time and zone, a leap day, a month, `2026-02-30` and `March 3`.
  - `page-kind.test.ts`: each mark with 5 cards; each mark with 4 cards (`null`); 5 cards without a mark (`null`); 5 cards that share one address (`null`); 5 cards with links to another origin (`null`); cards in `<nav>`, in a site `<header>` and hidden (`null`); cards whose title is in `<article><header><h2>`; cards wrapped in one `<a>`; a card whose first link is its category; a post at `/category/news/my-post` with 6 related cards (`null`); `/category/news/page/2`; a page with `og:type` `product` or with a `BlogPosting` as its main entity (`null`); the root path (`null`); 100,000 nested `<div>` and 100,000 sibling cards in under 5 seconds.
- [ ] **Step 2: Run `npx vitest run test/own test/run.test.ts`.** Expected: the new tests fail.
- [ ] **Step 3: Implement,** and extend `test/rules/context.ts`. Hand-built `Deps` gain `idle: () => 0`, and hand-built `Fetched` gain `waited: 0`.
- [ ] **Step 4: Run `npm run typecheck && npx vitest run`.** Expected: pass, and no snapshot changes.
- [ ] **Step 5: `npm run build`, then commit** `refactor: share the readers of dates, directives and listing pages`.

---

### Task 3: Listing pages and article age

**Files:**
- Create: `src/rules/listing-structured-data.ts`, `src/rules/content-refreshed.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `test/rules/page-checks.test.ts`
- Regenerate: `test/fixtures/report.json`, the aggregate snapshots, `dist/`
- Test: `test/rules/listing-structured-data.test.ts`, `test/rules/content-refreshed.test.ts`

**Interfaces:**
- Consumes: `listing`, `editorial` (`src/own/page-kind.ts`); `datesOf`, `lastMoment` (`src/own/dates.ts`, Task 2); `readJsonLd`, `microdataTypes`, `rdfaTypes`, `ARTICLE_TYPES`, `PRODUCT_TYPES` (`src/own/json-ld.ts`); `pageHtml`, `cut`; `isObject`.
- Produces: nothing for later tasks.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `listing-structured-data` | page | The entries of a listing as data | The page has a list with entries, whether or not it was recognized as a listing; the message names the type | A listing whose list has no entries. Or that has 5 or more marked-up entries and no list. Or that has neither and only a likely mark. Or that has neither and a broken JSON-LD block | A listing with a sure mark that has none of these | The page is not clearly a listing and has no list with entries |
| `content-refreshed` | page | A date from the last 12 months | The newest date is 366 days old or less; the message names its place and value | It is more than 366 days old; the message names it too | | The page is not clearly an article. Or it is news, a scholarly article or a report. Or it states no valid date that has come: `content-dates` judges that |

**`listing-structured-data`**

- **A list with entries,** the first of:
  - An entity of type `ItemList` or `OfferCatalog` whose `itemListElement` has 1 or more entries. An entry is anything but `null` and an empty string. A value that is an object with `@list` counts by that list.
  - An entity of type `CollectionPage` or `Blog` with 2 or more objects in `hasPart`, `blogPost`, `blogPosts`, `mainEntity` or `itemListElement`. This says the same thing in the words of another type. References by `@id` alone are objects and count.
  - Microdata or RDFa with the type `ItemList` or `OfferCatalog`. Its entries are not counted.
- **`BreadcrumbList`, `HowToSection` and `HowToStep` are no list here,** although schema.org derives them from `ItemList` or gives them its properties. Nearly every category page has breadcrumbs, so they would pass the rule for nothing. Types are compared by exact name.
- **A list without entries** is an `ItemList`, `OfferCatalog`, `CollectionPage` or `Blog` entity that does not meet the above.
- **Marked-up entries:** 5 or more JSON-LD entities whose type is in `ARTICLE_TYPES` or `PRODUCT_TYPES` without `Offer` and `AggregateOffer`; or 5 or more elements with such an `itemtype`, counted in one walk with `itemTypes`.
- The order of the verdicts: pass, then skip, then the warnings in the order of the table, then fail. The message for a broken block names `structured-data-valid` as the thing to fix first, as the other structured data checks do.
- A `fail` or `warn` on a listing gives the `why` of `listing`.

**`content-refreshed`**

- **Which dates:** all that `datesOf` gives, published and modified, and each `<time>` in the article. The newest wins, so a mention of a recent date in the article can only make the verdict better.
- A date whose `lastMoment` is more than 2 days after now is left out: it is a mistake or an event to come. Two days cover every time zone and the end of the day that `lastMoment` takes.
- **Now** is `Date.now()`, as in `cache-headers`. Tests set it with `vi.useFakeTimers({ now, toFake: ['Date'] })`.
- **Age** is now minus `lastMoment`, compared with 366 × 86,400,000 ms. The message gives it in whole days.
- **Not judged for their type:** a JSON-LD entity or microdata of `NewsArticle`, `AnalysisNewsArticle`, `BackgroundNewsArticle`, `OpinionNewsArticle`, `ReportageNewsArticle`, `ReviewNewsArticle`, `LiveBlogPosting`, `SatiricalArticle`, `AdvertiserContentArticle`, `ScholarlyArticle` or `Report` anywhere on the page. The message names the type.
- The check never asks for a newer date without newer content. The message says that the article may need a review, not that its date must change.

- [ ] **Step 1: Write failing tests:** one case per filled cell.
  - Listing: `ItemList` in `@graph`, nested as the `mainEntity` of a `CollectionPage`, and with `itemListElement` as `{ "@list": [...] }`; `numberOfItems` without entries (`warn`); a `Blog` with 2 and with 1 `blogPost`; a category page with a `BreadcrumbList` only (`fail`); the same with a path mark only (`warn`); 5 `Product` entities without a list (`warn`); 4 of them with a sure mark (`fail`); a list on a page that is no listing (`pass`); an empty list there (`skip`); a landing page with 6 feature cards (`skip`); microdata `ItemList`.
  - Refreshed: 366 days old and one day more; an old `datePublished` with a recent `dateModified`; a date next year beside an old one (`warn`) and alone (`skip`); `2026-01` as a month; a `NewsArticle` from 2019 (`skip`); a date only in the text (`skip`); a list page (`skip`).
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Add the two rules to the catalog** at the places given above. Implement and register the checks: `listingStructuredData` after `faqStructuredData`, `contentRefreshed` after `contentDates`. Extend the list in `page-checks.test.ts` in the same order.
- [ ] **Step 4: Run `npx vitest run -u` twice** and read `git diff test/`. Expected: the changes listed for Task 3 under "What changes in aggregate mode", and nothing else.
- [ ] **Step 5: Run `npx vitest run && npm run test:scripts`.** Expected: pass, with `scripts/unchecked-rules.txt` unchanged.
- [ ] **Step 6: `npm run build`, then commit** `feat: check the markup of listing pages and the age of articles`.

---

### Task 4: AI crawlers

**Files:**
- Create: `src/rules/pages-open-to-ai-search.ts`, `src/rules/training-policy-consistent.ts`, `src/rules/ai-crawler-response-time.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `test/rules/page-checks.test.ts`
- Regenerate: `test/fixtures/report.json`, the aggregate snapshots, `dist/`
- Test: one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `ANSWERING_CRAWLERS`, `TRAINING_CRAWLERS`, `rulesFor`, `allows`, `isAllowed`, `readRobots`, `listedAgents` (`src/own/robots.ts`); `notIndexable` (`src/own/indexing.ts`); `waited` (`src/own/fetcher.ts`); `BOT` (`src/rules/bot-http-access.ts`); `requireAnswer`, `reasonOf` (`src/own/check.ts`), and from #47 and #48:

```ts
// src/own/links.ts
export function evenly<T>(items: T[], limit: number): T[];
// src/own/check.ts
export function perRun<T>(work: (ctx: SiteContext, key: string) => Promise<T>): (ctx: SiteContext, key?: string) => Promise<T>;
```

- Produces: nothing for later tasks.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `pages-open-to-ai-search` | page | AI search may fetch the page | Each judged crawler may fetch it, or there is no `robots.txt` | Some may and some may not. Or none may, and Googlebot may not either | None may, and Googlebot may | `notIndexable` gives a reason. Or no crawler is left to judge, because none may fetch `/` |
| `training-policy-consistent` | site | One answer for all training crawlers | Each of `TRAINING_CRAWLERS` may fetch `/`, or none may, or there is no `robots.txt`; the message says which | Some may and some may not; the message lists both groups | | |
| `ai-crawler-response-time` | site | A quick start of the answer | The fastest try of every tested page took 1,800 ms or less | That of one or more pages took longer; the message gives how many of how many, and the slowest page with its time | | No tested page answers the crawler with a page |

**`pages-open-to-ai-search`**

- **Judged crawlers:** those of `ANSWERING_CRAWLERS` that may fetch `/`. The others already fail `ai-crawlers-allowed`, and one line in `robots.txt` should not fail twice.
- The path is the path and query of the page's final URL, as `URL` writes them.
- `robots.txt` is read once per run through `perRun`, together with `rulesFor` of each judged crawler and of `Googlebot`. A `robots.txt` that cannot be read throws, so every page gets `error`. When `why` of `readRobots` is not null, the page passes, as in `ai-crawlers-allowed`.
- **Why Googlebot decides between `warn` and `fail`:** a rule that also keeps Google out was not written against AI. The page may be private and in the scan by mistake.
- `notIndexable` is asked first, so a page with `noindex` costs no request.
- The message names the crawlers with `listedAgents` and the path, cut with `cut`.

**`training-policy-consistent`**

- It asks `isAllowed(robots, agent, '/')` for each of `TRAINING_CRAWLERS`. `OTHER_TRAINING_AGENTS` are not compared: a site that names all the large ones and not `omgili` is consistent enough, and few files name them.
- `Content-Signal`, `Content-Usage` and `__usage_ai-training` are not compared. The draft of the shared token says that it is a preference about use, independent of the rules for crawlers, and no directive for crawling. A site that lets crawlers in and asks them not to train contradicts nothing.
- A rule for a part of the site, such as `Disallow: /private` for one crawler, is no difference, because only `/` is asked.

**`ai-crawler-response-time`**

- **Pages:** `evenly(ctx.pages, 5)`, one after another.
- **Tries:** `ctx.fetcher.get(url, { userAgent: BOT, again: n, body: false })` with `n` 1, 2 and 3, one after another. It stops at the first try of 1,800 ms or less. So a quick site gets one request per page, and the check makes 15 requests at most.
- **The time** is `waited`. A second try may come from a cache. That makes the check lenient on purpose.
- **1,800 ms** is where the referenced guide starts to call the time to the first byte poor.
- A page whose first try answers with a status of 400 or above, except 429 and 5xx, or ends on another origin, is passed over: `bot-http-access` judges a refusal.
- A try that is rejected, or answers 429 or 5xx through `requireAnswer(answer, BOT)`, ends the tries of its page. When an earlier try of that page gave a time, that time counts. Otherwise the page is unread. When no page gave a time and one or more are unread, the check throws the first reason. When some pages gave a time, the message says how many could not be read.
- **It never fails.** The same server is slower from far away, and the other checks of the run ask it for pages at the same time.
- `reach` is `public`, so a local build is not timed.
- The message says that the time is measured from the machine of the scan. Times are whole milliseconds.

- [ ] **Step 1: Write failing tests:** one case per filled cell.
  - Pages: `Disallow: /blog` for each answering crawler with Googlebot allowed (`fail`), the same under `*` (`warn`); `Allow: /$` with `Disallow: /` for each answering crawler, on a page (`fail`) and on `/` (`pass`); a rule with a query, `Disallow: /*?sort=`; `Disallow: /` for each answering crawler (`skip`); `/` closed to one crawler and the page to all others (`fail`); `noindex` makes no request; a canonical address elsewhere (`skip`); HTML at `/robots.txt` (`pass`); 503 (throws); two pages of one run ask for `robots.txt` once.
  - Training: all eight blocked by name; `User-agent: *` with `Disallow: /` (`pass`, none may); only `GPTBot` blocked (`warn`); `Disallow: /private` for one (`pass`); a group for `__usage_ai-training` with `Disallow: /` and nothing else (`pass`); no file (`pass`); 503 (throws).
  - Time: 1,800 and 1,801 ms; slow, then quick on the third try (`pass`), with the exact list of requests; one request per page on a quick site; 12 pages test 5; every request says `GPTBot`; 403 for each page (`skip`); a redirect to another origin (`skip`); one page 503 and one quick page (`pass`, which names the unread one); every page rejected (throws); slow, then 503 (`warn`).
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Add the three rules to the catalog** at the places given above. Implement and register the checks: `pagesOpenToAiSearch` after `indexingAllowed`, `trainingPolicyConsistent` after `trainingCrawlerPolicy`, `aiCrawlerResponseTime` after `cacheHeaders`. Add `pages-open-to-ai-search` to the list in `page-checks.test.ts` in the order of `CHECKS`.
- [ ] **Step 4: Run `npx vitest run -u` twice** and read `git diff test/`. Expected: the changes listed for Task 4 under "What changes in aggregate mode", and nothing else.
- [ ] **Step 5: Run `npx vitest run && npm run test:scripts`.** Expected: pass, with `scripts/unchecked-rules.txt` unchanged.
- [ ] **Step 6: `npm run build`, then commit** `feat: check page access, policy and response time for AI crawlers`.

---

### Task 5: Documentation and full verification

**Files:**
- Modify: `README.md`, `docs/catalog.md`, `CLAUDE.md`, `site/content/sections/features.md`, `site/content/pages/about.md`, the visual baselines in `site/e2e/`, `test/catalog.test.ts`

- [ ] **Step 1: Add a test to `test/catalog.test.ts`:** every rule whose `reach` is `local` or `public` is a key of `CHECKS`. Remove the tests per profile and job that it covers. Expected: it passes, since #46 to #49 and the tasks above are done and `scripts/unchecked-rules.txt` is empty. When it fails, report the missing ids, do not weaken the test, and leave out Step 2.
- [ ] **Step 2: Drop the word "preview" from own mode.** The spec ties it to the last of the new rules.
  - `README.md`: the heading becomes `## Own mode`, each link to `#own-mode-preview` becomes `#own-mode`, the table of modes loses "a preview", and the note under the heading goes. Keep its last point as a plain sentence: a report without failures does not mean that a site passes every rule, because some rules need a browser or a hosted service. Keep the sentence about `not checked yet`: a new rule can still come without a check.
  - `CLAUDE.md`, `site/content/sections/features.md` and `site/content/pages/about.md`: the same word and the same links.
  - `docs/adrs/0011-*.md` stays: its sentence about the preview says until when.
  - The page text changes, so the site's visual baselines do. Refresh them as `docs/site.md` says under "Visual baselines". When Docker is not there, say so in the report: the CI job gives the linux ones.
- [ ] **Step 3: Update the rest of `README.md`,** only what a caller sees change:
  - "What can be checked where": the catalog has rules with `reach` `hosted`, such as `ai-citations`. Own mode lists them under **Not checked**.
  - "How pages are judged": the rules about dates, authors and the age of the content judge only an editorial page. `listing-structured-data` judges only a page that is clearly a listing. The catalog states how each is recognized.
  - "Requests": a row for `ai-crawler-response-time`: a few pages of the run as `GPTBot`, up to 3 times each, to time the server. It reads only the headers. The sentence that names `no-bot-interference` as the one exception to "fetched once" now names both.
  - The section on verdicts in aggregate mode: a rule that none of the scanners in the run checks also has the verdict `skip` and empty cells, and is in the count of skipped rules.
- [ ] **Step 4: Update `docs/catalog.md`:** the table of helpers gains `dates.ts` (the dates an article states), `indexing.ts` (robots directives and the canonical address) and `rulesFor` in `robots.ts`. Its row for `page-kind.ts` gains the listing. Its row on repeating a request gains `waited`, the time a server took to start its answer. In the row for `checks` in "The shape of a rule", say that a rule with `{}` is a skipped row in aggregate mode.
- [ ] **Step 5: Check the wording.** Compare each new title and description with the 18 issue names in this plan: no shared run of four words. Read each as the owner of a site who has never heard of this project.
- [ ] **Step 6: Run everything:** `npm run typecheck && npm run test:coverage && npm run typecheck:scripts && npm run test:scripts && npm run lint:workflows && npm run build && git status --short`. From `site/`: `npm run typecheck && npm test`. Expected: all pass at 100% coverage, and nothing uncommitted under `dist/`.
- [ ] **Step 7: Run it on the fixture site.** Start `node scripts/serve-fixture-site.mts &`, then `npx -y node@24 dist/cli.js scan http://localhost:8787/ --scanners rollcall --output-dir <scratch folder>/own`. Expected in `scorecard.md`: the five hosted rules are under "needs a hosted service", `ai-crawler-response-time` is under "needs the public site", nothing is under "not checked yet", `pages-open-to-ai-search` and `training-policy-consistent` pass, and `listing-structured-data` and `content-refreshed` are skipped. Stop the server by its process id.
- [ ] **Step 8: Run it on a small blog.** In the scratch folder, not in the repository, write a server with a category page of 6 posts (body classes `archive category`), a post from 2019, and a `robots.txt` that keeps the answering crawlers from `/category/`. Scan both pages with `--profile content`. Expected: `listing-structured-data` and `pages-open-to-ai-search` fail for the category page, and `content-refreshed` warns for the post. Add an `ItemList` and remove the lines from `robots.txt`. Expected: both pass. Stop the server by its process id.
- [ ] **Step 9: Run it once against the project's own site,** `https://agentic-rollcall.andrewconnell.com/`, with `--profile content`. Confirm each `fail` and `warn` of the five new checks by hand. Compare the time in `ai-crawler-response-time` with `curl -s -o /dev/null -w '%{time_starttransfer}' -A GPTBot <url>`: it must not be larger by more than normal variation. A wrong verdict is a bug in the check: fix it, with a test, in a commit of its own.
- [ ] **Step 10: Commit** `docs: describe the new rules and end the preview of own mode`.

---

## For issue #52

The pairs for the add-on that maps Ahrefs' findings to rules. The ids that Ahrefs' API gives for these issues were not part of the source, so #52 has to read them from the API. This plan adds no `ahrefs` key.

| Rule | Ahrefs issue | The rule is from |
| --- | --- | --- |
| `structured-data-page-type` | Article page missing Article schema | Before this plan |
| `structured-data-page-type` | Product page missing Product schema | Before this plan |
| `content-dates` | Article page missing machine-readable dates | Before this plan |
| `faq-structured-data` | FAQ page missing FAQPage schema | Before this plan |
| `server-rendered-content` | Main content requires JavaScript rendering | Before this plan |
| `site-identity` | Organization schema missing or incomplete | Before this plan |
| `html-download-size` | Page size exceeds 2 MB crawl limit | Before this plan |
| `listing-structured-data` | Category page missing ItemList schema | This plan, with a check |
| `content-refreshed` | Content not refreshed in 12+ months | This plan, with a check |
| `content-refreshed` | Cited content not refreshed in 12+ months | This plan, with a check |
| `training-policy-consistent` | Inconsistent AI training bot policy | This plan, with a check |
| `pages-open-to-ai-search` | Indexable page blocked from all AI search bots | This plan, with a check |
| `ai-crawler-response-time` | Slow server response for AI crawlers | This plan, with a check |
| `indexnow-submissions` | Changed pages not submitted to IndexNow | This plan, hosted |
| `modified-date-accurate` | Date modified missing or not updated after content change | This plan, hosted |
| `ai-citations` | Page not cited in AI answers | This plan, hosted |
| `ai-citations-kept` | Page lost AI citations | This plan, hosted |
| `content-distinct` | Similar AI-generated content | This plan, hosted |

- Two rules map two issues each. A finding then shows both, each with its own count of addresses.
- `site-identity` can pass while Ahrefs calls the Organization incomplete, and `html-download-size` warns at half the size that Ahrefs reports. Both are differences of threshold, not of topic.
- The rules as built also differ in what they judge, so the two can disagree about one address:
  - `pages-open-to-ai-search` fails only when a group that names an AI search crawler keeps them all out while Googlebot and the rules for `*` let the page be fetched. A page that the group `*` closes too gives a warning, one that Googlebot may not fetch either is skipped, and a site that closes `/` to all of them is left to `ai-crawlers-allowed`.
  - `content-refreshed`, `training-policy-consistent` and `ai-crawler-response-time` never fail, only warn. The first skips news, scholarly articles, reports and any page that is not clearly an article. The third times at most 5 pages of a run, so an address that Ahrefs calls slow may not be among them.
  - `listing-structured-data` fails only a page that its content system marks as a listing, or one with `og:type` `product.group` at an address below `/collections/`. One that only its address marks gives a warning.
