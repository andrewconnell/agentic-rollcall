# The rule catalog

[`catalog/rules.json`](../catalog/rules.json) decides which checks of the three scanners mean the same thing. Each rule becomes one row of the report, with every scanner's verdict beside it. The file is data only: the verdicts always come from a scanner.

`parseCatalog` in [`src/catalog.ts`](../src/catalog.ts) validates the file and reports every problem at once. [`test/catalog-coverage.test.ts`](../test/catalog-coverage.test.ts) fails when a recorded scan has a check that no rule maps, or when a rule maps a check that the recorded scan no longer returns.

## Sources

`sources` lists each scanner and each add-on once. The reports take their names and links from it.

```json
{ "id": "ahrefs", "title": "Ahrefs", "link": "https://ahrefs.com/site-audit", "kind": "addon" }
```

| Field | Rule |
| --- | --- |
| `id` | The id of a scanner or an add-on in [`src/types.ts`](../src/types.ts). Each has one entry. |
| `title` | The name that the reports show. |
| `link` | An `https` link to the source's own site. |
| `kind` | `scanner` or `addon`. |

## The shape of a rule

```json
{
  "id": "sitemap",
  "title": "An XML sitemap is published",
  "description": "Crawlers can find a well-formed XML sitemap that lists the pages of the site.",
  "category": "discovery",
  "job": "site-pages",
  "severity": "medium",
  "scope": "site",
  "references": ["https://www.sitemaps.org/protocol.html"],
  "profiles": ["base"],
  "reach": "local",
  "judges": "site",
  "checks": {
    "isitagentready": ["sitemap"],
    "isagentready": ["ia.xml-sitemap"]
  }
}
```

| Field | Rule |
| --- | --- |
| `id` | Lowercase words joined by hyphens. It names the requirement, never a scanner. Reports and callers' accept files use it as a stable key: see [Change a published rule](#change-a-published-rule). |
| `title` | A short statement that is true when the site passes. |
| `description` | Plain sentences that say what the rule requires of a site, in words that hold for any scanner. The reports of both modes print it as the goal of the rule, so it never says how one scanner judges. |
| `judging` | Optional. How the check of Rollcall's own scanner judges the rule: its thresholds, how it recognizes the kind of a page, what warns and what fails. The reports print it under the goal, as "How Rollcall judges it", only for a rule that the own scanner judged. |
| `category` | One of the names in `categories`; see below. |
| `job` | The id of one entry in `jobs`; see [Jobs](#jobs). |
| `severity` | `high` when agents cannot reach or read content without it, `low` for an emerging protocol, file or convention that few agents or sites support yet, otherwise `medium`. |
| `scope` | `page` when the recorded answers differ between pages or afdocs reports the check per page, otherwise `site`. |
| `references` | `https` links to the governing spec or standard, never to a scanner. Leave the list empty when no standard governs the rule. |
| `profiles` | The kinds of site the rule is for: `["base"]` for a rule that every site needs, otherwise one or more of `content`, `docs`, `ecommerce` and `app`. A `base` rule is in every profile. |
| `reach` | Where the check of Rollcall's own scanner can run: `local` (any address the runner can fetch), `public` (only the deployed site, such as for headers, certificates and DNS records), `browser` (only with a rendered page) or `hosted` (only a service with stored data or a verified identity). |
| `judges` | What that check judges: `page` (one answer per page) when the requirement is about what a page holds, such as its headings or image text, otherwise `site` (one answer for the site). It can differ from `scope`, which records how the other scanners answer. |
| `checks` | The check ids of the other scanners, and of an add-on. An add-on's ids are the names that the source gives its issues, in lower case with single spaces. They are no checks of a scanner: an accept file cannot pin them, and the canary does not watch them. See [Map an add-on's finding](#map-an-add-ons-finding). A check id belongs to one rule only. A rule may map one source only, or none. A rule without a scanner here is one that only Rollcall's own scanner checks. In aggregate mode, such a rule is a skipped row with empty cells. The field never names `rollcall`, whose check ids are the rule ids. Callers' pins depend on this mapping: see [Change a published rule](#change-a-published-rule). |

## What a hosted service would check

A rule with `reach: hosted` needs data that a service stores over time, or an identity that another service has verified. No run on your own machine can judge it. The `hosted` rules in [`catalog/rules.json`](../catalog/rules.json) are the list of what such a service would check. Such a rule has no file in `src/rules/` and no line in [`scripts/unchecked-rules.txt`](../scripts/unchecked-rules.txt). Its `description` says which stored data the verdict needs, and own mode lists it under "Not checked".

An [add-on](../README.md#add-outside-data-with-an-add-on) can supply a finding for such a rule. The rule stays "not checked", because a finding is no verdict.

## Rules without a check

Every rule with `reach: local` or `reach: public` has a check of Rollcall's own scanner. [`scripts/unchecked-rules.txt`](../scripts/unchecked-rules.txt) lists any that has none. These rules have no check. A `browser` rule needs a rendered page and is not checked yet. A `hosted` rule needs [a hosted service](#what-a-hosted-service-would-check).

| Rule | Reason |
| --- | --- |
| `ai-citations` | `reach: hosted` |
| `ai-citations-kept` | `reach: hosted` |
| `indexnow-submissions` | `reach: hosted` |
| `modified-date-accurate` | `reach: hosted` |
| `content-distinct` | `reach: hosted` |
| `keyboard-access` | `reach: browser` |
| `widget-state` | `reach: browser` |
| `mcp-apps` | `reach: browser` |
| `webmcp-tools` | `reach: browser` |
| `webmcp-coverage` | `reach: browser` |
| `webmcp-tool-safety` | `reach: browser` |

## Categories

| Category | What belongs in it |
| --- | --- |
| `discovery` | Files and signals that let an agent find what a site offers |
| `access` | Whether automated clients are allowed in and can reach the content |
| `content` | Whether a fetched page is readable and well structured |
| `interfaces` | Things an agent can call or act through |
| `trust` | Security headers, identity, provenance and usage preferences |

The rules for form labels, autocomplete, button names, keyboard access and widget state are `interfaces`, not `content`, because an agent operates those controls to act on the page rather than reads them.

The `llms.txt` rules are `medium`, not `low`, although the format is a proposal: any agent that can fetch a text file can use `llms.txt`, while a `low` rule has an effect only where both sides support the one protocol, file or convention it names.

Rules are listed in the order of the categories, and inside a category from the most fundamental to the least. The report keeps that order.

## Jobs

A job is a piece of work that turns several rules green. Its entry in `jobs` has an `id` and a `title`:

```json
{ "id": "markdown-output", "title": "Repair the markdown output" }
```

- **A rule is not a job.** Two checks are one rule only when one fix turns both green. A job groups rules that need different fixes, when the same person would make those fixes in the same place.
- **Title:** a short instruction in our own words, such as "Publish a complete llms.txt". It must suit any site. It never says how to do the work.
- **Order:** the report lists the jobs of failing rules by severity, and jobs of equal severity in the order of `jobs`.
- **Every rule names one job,** and every job is named by at least one rule.

## When two checks are one rule

Two checks belong to one rule only when a single fix on the site would turn both green. A shared topic is not enough.

- **Same rule:** two scanners each look for an A2A agent card. Publishing the card fixes both.
- **Different rules:** one scanner asks whether `robots.txt` names AI crawlers, another whether it lets them in. A file that names a crawler in order to block it passes the first and fails the second.
- **One scanner is finer than another:** write one rule per distinct fix. Map the coarser check to the rule whose fix it tests most directly.

When you are unsure, keep the checks apart. A wrong merge hides a real difference; a missed merge only shows two rows.

Test a merge by reading the scorecard. A row under "Scanners disagree" must be a real difference of opinion about the same thing. If the scanners looked at different things, split the rule.

## Add a scanner check

1. Find the check id in the report, under "Unmapped checks", or in the recorded responses in [`test/fixtures/`](../test/fixtures/).
1. Work out what the check tests. Use its result message, the scanner's public pages and the governing standard. Follow the licence rule below.
1. Add the id to the rule that the same fix satisfies, or write a new rule. A new rule also names the `job` that its fix belongs to, and needs a [fix entry](#fix-entries).
1. If the recorded response does not have the check yet, record it again with [`scripts/record-fixtures.mts`](../scripts/record-fixtures.mts).
1. Run `npx vitest run test/catalog-coverage.test.ts`.
1. Run `npx vitest run -u` twice. The first run writes `test/fixtures/report.json`, and the second renders the scorecard and the badge from it.
1. Read the changes to the scorecard snapshot in [`test/render/__snapshots__/`](../test/render/__snapshots__/) before you commit them.
1. Run `npm run build` and commit `dist/`, because the bundles contain the catalog and the fix entries.

## Add a check of the own scanner

The check of a rule is `src/rules/<rule-id>.ts`. Its type is `Check` in [`src/own/check.ts`](../src/own/check.ts).

1. Read the `description` and the `references` of the rule. The description decides what passes.
1. Write the check and its test in [`test/rules/`](../test/rules/). Make all requests with `ctx.fetcher`.
1. Register the check in [`src/rules/index.ts`](../src/rules/index.ts), and remove the rule id from [`scripts/unchecked-rules.txt`](../scripts/unchecked-rules.txt).
1. Add a check that judges pages to the list in [`test/rules/page-checks.test.ts`](../test/rules/page-checks.test.ts).
1. State in the `judging` of the rule each threshold, how the check recognizes the kind of a page, what warns and what fails. Leave the `description` as it is.
1. Run `npm run build` and commit `dist/`.

| Need | Use |
| --- | --- |
| Judge a response that is no readable page, such as a `401` or a redirect to another origin | The `judgeUnread` member of a page check |
| The status of an address, without its body | `ctx.fetcher.get(url, { body: false })` |
| A file that a site can answer with a web page instead, such as a markdown version | `ctx.fetcher.get(url, { body: 'markdown' })`, which keeps only the start of a web page |
| Send a request again on purpose | `ctx.fetcher.get(url, { again: n })` |
| The time that a server took to start its answer | `waited` of the answer, in milliseconds. It leaves out the queue, the redirects, the body and the scanner's own work. |
| The home page | `homePage` in [`check.ts`](../src/own/check.ts) |
| A file, or a page that is not one of the run | `readFile` for a well-known file, else `readAddress` or `readWhole`, in [`files.ts`](../src/own/files.ts). They judge each address and each redirect before it is asked. |
| The elements and the text of a page | `parseHtml`, `elements`, `visibleText` and `pageText` in [`check.ts`](../src/own/check.ts). They leave out `<template>` and `<noscript>`, and the text also leaves out scripts and styles. |
| The same without what `hidden` or `aria-hidden="true"` hides | Pass `isHidden` from [`check.ts`](../src/own/check.ts): `elements(root, isHidden)`, `pageText(root, isHidden)` and `visibleText(root, { skips: isHidden })`. Without it, hidden content stays. |
| Lines and policies of `robots.txt` | [`robots.ts`](../src/own/robots.ts). To ask about many paths for one crawler, read `rulesFor` once and call `allows`. |
| The robots directives of a page, and whether search engines may list its address | `robotsDirectives` and `notIndexable` in [`indexing.ts`](../src/own/indexing.ts). The second also reads the canonical address. |
| The dates that an article states for a machine | `datesOf` and `lastMoment` in [`dates.ts`](../src/own/dates.ts) |
| The lines, code fences, links and visible text of markdown | `readMarkdown`, `linksOf` and `plainText` in [`markdown.ts`](../src/own/markdown.ts) |
| The markdown version of a page, or a check that judges it | `markdownCopy` and `copyCheck` in [`markdown-copy.ts`](../src/own/markdown-copy.ts). All checks of a page share one copy. Use `copyCheck` when the check also judges a listed markdown file. |
| Web addresses out of a list of links, or an even sample of a list | [`links.ts`](../src/own/links.ts) |
| The `Link` header | [`link-header.ts`](../src/own/link-header.ts) |
| JSON-LD and microdata | [`json-ld.ts`](../src/own/json-ld.ts) |
| Whether a page is an article, a product page or a listing | `editorial`, `pageKind` and `listing` in [`page-kind.ts`](../src/own/page-kind.ts) |
| A byline, and what belongs to an article and not to its comments | [`article.ts`](../src/own/article.ts) |
| Login walls and challenge pages | [`access.ts`](../src/own/access.ts) |
| The panels of tabs and accordions | `panelGroups` in [`panels.ts`](../src/own/panels.ts) |
| The sitemaps of a site, and the pages that they list | [`sitemaps.ts`](../src/own/sitemaps.ts), and `sitemapPages` in [`pages.ts`](../src/own/pages.ts) |
| Links to developer documentation, and whether a page or a site is one | [`developer.ts`](../src/own/developer.ts). Use `docsPage` to judge one page, and `docsSign` to ask whether the site has any. |
| An address that no site has, to tell a catch-all answer from a real one | `MISSING_PATH` in [`check.ts`](../src/own/check.ts), and `missingBody` in [`markdown-copy.ts`](../src/own/markdown-copy.ts) for markdown |

## Map an add-on's finding

A finding of an add-on stands beside the rule whose `checks` hold its id. It changes no verdict ([ADR 0013](adrs/0013-add-on-findings-never-change-a-verdict.md)).

1. Find the name of the issue in the report, under "Unmapped findings of" the add-on.
1. Pick the rule that the same fix satisfies, as for a [scanner check](#when-two-checks-are-one-rule). When no rule fits, write a new one or leave the issue unmapped.
1. Add the name to the `checks` of the rule, under the id of the add-on, in lower case with single spaces. `parseCatalog` refuses any other form.
1. For Ahrefs, add the name to the list in [`test/addons/ahrefs-names.ts`](../test/addons/ahrefs-names.ts), to the answer in [`test/fixtures/ahrefs/issues.json`](../test/fixtures/ahrefs/issues.json) and to `MAPPED` in [`test/addons/ahrefs-mapping.test.ts`](../test/addons/ahrefs-mapping.test.ts). An issue that stays unmapped goes in `UNMAPPED` there, with the reason.
1. Run `npm run build` and commit `dist/`.

When the source renames an issue, its findings are listed as unmapped under the new name. The old id has no effect until someone replaces it. The `See also:` line of own mode names the mapped issues of a rule also in a run without the add-on, so a new id changes that line.

## Change a published rule

Callers name rule ids, and scanners under `pin`, in their [accept files](../README.md#accept-a-failure-you-chose). They also name rule ids under `exclude` in the [config file](../README.md#exclude-a-rule) of the own scanner. An edit to the catalog can stop their runs or widen what they accepted.

| Edit | Effect on a caller who lists the rule | What to do |
| --- | --- | --- |
| Rename or remove a rule | The run stops with an input error | Treat it as a breaking change |
| Remove the last check that a rule maps for a scanner | The run stops when the caller pins that scanner | Treat it as a breaking change |
| Map another check to a rule | An acceptance without a pin also covers the new check. A pin breaks when the new check fails or warns with a message that is not pinned. | Say so in the pull request |
| Change the title of a rule | None. An accept file names the id. | Change the heading of its [fix entry](#fix-entries) too, and run `npm run build` |
| Move a rule to another job, or rename a job | None. An accept file names rules, never jobs. | Nothing |

- **Breaking change:** give the pull request a title with `!`, such as `feat!: rename a catalog rule`, so that release-please notes it in the changelog as breaking. Name the old and the new rule id in the description.

## Fix entries

`catalog/fixes/<rule-id>.md` tells an agent how to fix one rule on any site. Every rule has one. The **Fix** and **Check it worked** parts go into the [prompts](../README.md#hand-a-fix-to-an-agent) that `fix-prompts.md` and `report.html` hold for each rule that fails or warns.

```markdown
---
rule: hsts
description: Use when responses have no Strict-Transport-Security header, or one with a short period.
applies: Every site that is served over HTTPS.
needs: headers
---

# HSTS is enabled

## Fix

## Check it worked

## What we did here
```

| Part | Rule |
| --- | --- |
| `rule` | The id of the rule, and the name of the file. |
| `description` | When to use the entry, in the form that the description of a skill takes. |
| `applies` | Which sites the rule is for, so that the owner of another site can accept the failure instead. |
| `needs` | What the fix takes: `content` (add or change pages), `files` (publish a static file), `headers` (control the responses), `server` (run something) or `decision` (the owner must choose first). |
| `# heading` | The title of the rule. |
| **Fix** | Steps for an agent that works on somebody else's site. It names no path of this repo. Where hosts differ, it says what to do on each kind. The standard is in the `references` of the rule, which are the authority when the two differ. |
| **Check it worked** | A command or an action, and the result to expect. A command in it changes nothing on the site, and downloads and runs no package. A step that tries something, such as a form, a tool or a task for an agent, says to do it on a test copy of the site, never on the live site. Add such an entry to `TRIALS` in [`scripts/fix-entries.test.mts`](../scripts/fix-entries.test.mts). |
| **What we did here** | The outcome on this project's own site, with a link to the issue or pull request. It says so when the steps are not tested. It is last, so that a tool can cut it off. |

**Fix** and **Check it worked** also go into the bundles, to be read away from this repository:

- A link in them starts with `https://`.
- They do not name `agentic-rollcall`.
- Together they are at most 3,000 characters (`PARTS_CAP` in [`scripts/fix-registry.mts`](../scripts/fix-registry.mts)). The generated file, with the parts of all entries, is at most 300,000 bytes. When it gets too long, shorten the longest entries.

A prompt gives these parts to an agent as instructions, so a reviewer must be able to see all of an entry:

- **Headings:** none of level 3 or deeper, none without text, none indented, none in a quote or a list item, and none underlined with `=` or `-`.
- **Code blocks:** fenced with three backticks, on a line of their own (not the line of a list marker), and closed. A fence is indented by at most three spaces, and an opening one has at most one word after it, the language.
- **Links:** `[text](address)` on one line, without a title, or the bare address. No link definitions (`[label]: address`).
- **Inline code:** closed on the line where it opens.
- **HTML:** only in code. This includes comments, and a placeholder such as `<name>`.
- **Characters:** no tab, no lone carriage return, no space other than the ordinary one, and no character that is invisible or turns the direction of the text. No private-use or unassigned code point. No HTML entity for a hidden character or a special space, such as `&nbsp;`. All of this is also true in code.

`npm run build` writes the two parts of every entry to [`catalog/fixes.generated.json`](../catalog/fixes.generated.json). Commit it with the entry, and never edit it by hand. [`scripts/fix-entries.test.mts`](../scripts/fix-entries.test.mts) fails when a rule has no entry, and when the file is older than the entries.

An entry never tells anyone to publish something that is not true of their site in order to pass a rule. The [licence rule](#licence-rule) applies to entries too. [`scripts/fix-registry.test.mts`](../scripts/fix-registry.test.mts) checks the format.

## Licence rule

- Write every title, description and fix entry in your own words. Never paste or closely paraphrase a scanner's text.
- Do not share a run of four or more words with a scanner's text, except a file path, a header name or the proper name of a standard.
- The name of an add-on's issue may be in `checks`, as an id, and nowhere else in the catalog.
- Never copy fix instructions. In the report, fix guidance is a link: the report adds each scanner's own link for the check, and the rule adds the standard. A [fix entry](#fix-entries) holds guidance in our own words.
- Never open or copy from the `github.com/isagentready/isagentready` repository. It is AGPL-3.0, and this project is MIT. The `afdocs` and `isagentready` npm packages are MIT and may be read.
