# An own scanner mode: Rollcall judges a site itself — design

- **Issue:** [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44), an epic with one sub-issue per step under [Steps](#steps)
- **Date:** 2026-12-30

## Intent

Rollcall reports what three scanners say and runs no check of its own ([ADR 0001](../adrs/0001-aggregate-three-scanners-run-no-checks.md)). Two of the three are hosted: they need a public URL, they have quotas, they can be down, and they decide what is checked.

Andrew wants a fourth scanner that is his own. It judges a site itself, where the CLI or the Action runs, against one rule list he owns. The other scanners stay in that list as cross-references, so a reader can see which of their checks each rule matches. The own scanner is meant to be run in place of the three, not beside them.

## Words

| Word | Meaning |
| --- | --- |
| Own scanner | The new scanner. Its id is `rollcall`. |
| Aggregate mode | A run of one or more of the three scanners, as today. |
| Own mode | A run with `scanners: rollcall`. |
| Check | The code that judges one rule. |
| Add-on | An optional source of outside data, such as Ahrefs. |

## Goals

- One rule list at the center: every rule says what it requires, which kinds of site it is for, where its check can run, and which checks of other scanners match it.
- The own scanner covers the deduped union of the three scanners' rules, and adds rules they do not have.
- It runs entirely where the CLI or the Action runs. No URL is sent to a scanning service.
- Profiles choose the rules for a kind of site. More than one may be picked.
- Exclusions take single rules out of a run.
- The caller chooses the pages: a list, or a sitemap with filters and a sample size. This serves a scan after each deployment, a scan of the pages a change touched, and a scheduled scan of a site or a section.
- Every failing rule comes with a prompt that a person can give an agent to fix it.
- The reports keep their form: JSON, scorecard, HTML page, badge.
- The catalog names the rules that only a hosted service could check.
- Add-ons bring in outside data. Ahrefs is the first. The scanner is complete without any.

## Non-goals

- A hosted service. The design only lists what one would have to check.
- Rendering pages in a browser.
- Finding pages by following links. Pages come from a list or a sitemap.
- A blended score or grade ([ADR 0003](../adrs/0003-no-blended-score.md) stands).
- Storing history or drawing trends.
- The same verdict as another scanner on every rule. Two readings of one standard can differ.

## Anti-goals

- Reading or copying the `isagentready/isagentready` repository, or any scanner's prose ([ADR 0002](../adrs/0002-catalog-holds-ids-and-own-words-only.md) stands).
- A rule that fails because its check could not run. "Not checked" is never a failure.
- An add-on that is missing, has no key or is down failing a run.
- Breaking a caller of aggregate mode. The default of `scanners` stays the three.
- A check that passes a site for publishing a file that is not true of it.

## Constraints

- **Licences.** A check is written from the standards in the rule's `references`, and from what a scanner shows in public: its check names, its result messages and its public pages. afdocs is MIT and may be read. Where a rule has no standard, the catalog's own description defines what passes.
- **A local build has no public face.** DNS records, the certificate, CDN headers and bot blocking exist only for the deployed site.
- **Conventions.** TypeScript only, erasable syntax, `strict`, the coverage gate, committed `dist/`, no new runtime dependency outside the bundles.
- **Published rule ids.** Callers name rule ids in accept files. [`docs/catalog.md`](../catalog.md#change-a-published-rule) says what an edit breaks.

## Approaches

| Approach | What it is | Trade-off |
| --- | --- | --- |
| **Rule-first engine (chosen)** | Each catalog rule has one check under the same id. A shared fetch layer downloads each resource once and gives it to every check that needs it. The engine sits behind the existing adapter interface. | Most work at the start. The rule list is the center, and reports, the accept file and a mixed run need no second code path. |
| One more adapter | The scanner has its own check ids, and the catalog maps them onto rules as it does for the three. | Quicker to start. Profiles and exclusions pass through a mapping for good, and the own scanner stays a guest in an aggregator's list. |
| Wrap afdocs and fill the gaps | Keep afdocs for the rules it covers and write only the rest. | Least code. A share of the verdicts stays another project's, and two systems pick pages. |

Andrew picked the rule-first engine. He also decided:

- The own scanner lives in this repo as a second mode, not in a new package.
- It is not meant to run beside the three. A run may still name both, and Rollcall says that this is not the intended use.
- The profiles are `content`, `docs`, `ecommerce`, `app` and `all`, and a run may pick more than one.
- Ahrefs is both a cross-reference in the catalog and an optional live add-on. Other add-ons may follow.
- Pages come from a sample list, a list of pages or a sitemap with wildcard or regex filters, and the caller names the DNS names to check.

Everything below is Claude's call unless it repeats one of these.

## Design

### Modes

- `scanners: rollcall` is own mode. `scanners` keeps its default, the three.
- A run that names `rollcall` and another scanner is a mixed run. It works as aggregate mode does today: `rollcall` is one more column, and the worst verdict wins. The run log and the top of the scorecard and of the HTML report say that the own scanner is not meant to be combined with the others.
- In a mixed run, profiles and exclusions decide only what the own scanner runs. A rule they leave out has an empty `rollcall` cell, and the row counts by what the other scanners said. The other scanners get the `urls` input as today, which is then required and keeps its limit.
- A private or local address is accepted when every scanner named runs locally: `afdocs`, `rollcall` or both.
- Own mode has no limit of ten URLs. The page selection below sets the size of a run.

### The catalog

`catalog/rules.json` moves to `"version": 2`. A rule gains:

| Field | Rule |
| --- | --- |
| `profiles` | The profiles the rule belongs to: `base`, or one or more of `content`, `docs`, `ecommerce` and `app`. A `base` rule is in every profile. |
| `reach` | Where the check can run: `local` (any address the runner can fetch), `public` (only the deployed site), `browser` (only with a rendered page) or `hosted` (only a service with stored data or a verified identity). |
| `judges` | What the own check judges: `site` (one answer for the site) or `page` (one answer per page). |
| `judging` | Optional. How the own check judges the rule: thresholds, how it recognizes the kind of a page, what warns and what fails. The reports show it only where the own scanner judged. |
| `checks` | As today, and it also takes an add-on's id, such as `ahrefs`, with that source's ids for the matching findings. |

- The name is `reach` because fix entries already use `needs` for something else.
- `scope` stays as it is. It records how the three scanners answer, and aggregate mode depends on it. `judges` follows what the rule is about: a rule on headings or image text judges pages, although a hosted scanner gives one answer for it. The own scanner reads `judges` and never `scope`.
- A new rule that only the own scanner has maps no other scanner. Its `checks` is empty.
- The catalog lists the known sources (the scanners and the add-ons) with a title and a link each, so a report can name them.
- Aggregate mode ignores `profiles` and `reach`.
- [`docs/catalog.md`](../catalog.md) gains these fields, how to choose their values, and a section that sends the reader to the `hosted` rules as the list of what a hosted service would check.

### Checks

- One module per rule under `src/rules/`, named by the rule id. A registry maps rule ids to checks.
- A check of a rule that judges the site returns one result. A check of a rule that judges pages returns one result per page.
- A result has a status (`pass`, `warn`, `fail`, `skip` or `error`), a message in our own words that names what was found, and the evidence: the URL, the header or the value.
- A rule that judges pages fails when any page fails. Its cell shows failing pages over tested pages, as the reports do today.
- A check that throws, or whose resource cannot be fetched, gives `error`. It never fails a run.
- A rule with `reach: browser` gets no check: script must run to judge it, and browser rendering is a non-goal. No verdict is guessed from the HTML as served.
- A rule with `reach: local` or `public` and no check yet is reported as "not checked yet". A guard test lists those rules, so the list is reviewed whenever it changes.

### The fetch layer

- Every request of a run goes through one layer that keeps each response for the run: a URL fetched plainly, with `Accept: text/markdown`, or as a named crawler is fetched once for each of those.
- It limits how many requests run at once, spaces requests to one host, and sets a time limit for each request and for the run.
- It names itself in `User-Agent` as `agentic-rollcall/<version>` with the project's URL, except where a check must ask as a named crawler.
- It fetches what the checks need whatever `robots.txt` says. The owner runs the scan on their own site, and several checks judge `robots.txt` itself.
- DNS answers come from the resolver of the machine.
- It is injected through `Deps`, so tests give it recorded responses.

### What gets scanned

One file, named by a new input `config`, holds the choices of own mode:

```yaml
site: https://example.com
profiles: [content, ecommerce]
dns: [example.com, docs.example.com]
pages:
  list: [/, /pricing, /blog/some-post]
  sitemap:
    url: /sitemap.xml
    include: ["/blog/**", "/^\\/docs\\/v[0-9]+\\//"]
    exclude: ["/tag/**"]
    sample: 50
exclude:
  - rule: agent-checkout
    reason: The store has no checkout of its own.
addons:
  ahrefs:
    project: 1234567
```

- `site` is the origin for site rules. Without a file, it is the origin of the first entry of `urls`.
- `pages.list` and `pages.sitemap` may be used together. The result is their union without repeats. Without a file, the pages are the `urls` input.
- `urls` is optional in own mode when the file gives `site`. When both are given, `urls` replaces `pages` for that run: a committed file holds the profiles, exclusions and DNS names, and a workflow passes the pages that a change touched. A URL on another origin than `site` is an input error.
- `include` and `exclude` match the path of a URL. An entry between slashes is a regular expression. Any other entry is a wildcard pattern where `*` stays inside one path segment and `**` crosses segments.
- `sample` takes that many of the matching pages, spread across the first path segments, and the same pages on every run while the sitemap does not change. Without `sample`, every match is scanned, up to a stated maximum that the file can raise.
- `dns` names the hosts whose records the DNS rules check. Without it, the host of `site`.
- A new input `profile` and a CLI flag give the profiles without a file. The input wins over the file.
- The file is read and checked with the other inputs. A mistake stops the run before any request ([ADR 0006](../adrs/0006-input-errors-stop-the-run.md)): a file that cannot be read, a wrong shape, an unknown profile, rule or add-on, a rule listed twice, an empty reason, or a pattern that does not compile.
- Giving `config` in a run without `rollcall` is an input error.

### Profiles and exclusions

- The rules of a run are the `base` rules and the rules of each picked profile. `all` picks every rule. The default is `all`: Rollcall does not guess the kind of site, and the README tells the caller to choose.
- A rule outside the picked profiles is not run and not counted. The report states the profiles and how many rules they left out.
- An excluded rule is not run. The report lists it under "Excluded" with its reason. It is in no count.
- The accept file keeps its meaning in own mode: the rule is run and shown, and not counted. A `pin` may name `rollcall`.
- An exclusion or acceptance of a rule that the profiles already leave out is pointed out, as an unused acceptance is today.

### Where a check runs

| Target | `local` rules | `public` rules | `browser` and `hosted` rules |
| --- | --- | --- | --- |
| A public site | Run | Run | Not checked |
| A local or private address | Run | Not checked | Not checked |

- "Not checked" rows carry the reason: needs the public site, needs a browser, needs a hosted service, or not checked yet. They are in a section of their own, and in no count.
- An add-on can supply a finding for a `hosted` rule, below.

### The rules

- Every rule in the catalog today gets `profiles`, `reach` and `judges`, and a check unless it is `browser` or `hosted`.
- Checks for the rules that afdocs covers may follow afdocs' logic, since it is MIT. Checks for the other rules follow the cited standard.
- New rules come from the Ahrefs "AI Discoverability" issues that can be judged from the pages and that no rule covers yet: schema that suits the kind of page, dates that a machine can read, and a response that is quick and small enough for a crawler. Each is added only after a look for an existing rule that the same fix satisfies.
- Ahrefs issues that need Ahrefs' own data become `hosted` rules: citations in AI answers, lost citations, IndexNow submissions, change history and similar AI-written content.
- "Main content needs JavaScript" is judged from the text in the HTML as served, with no browser.

### Fix prompts

- Every failing or warning rule gets a prompt. It holds the site, the rule's title and description, what the scan found, the failing pages up to a cap, the rule's references, and the **Fix** and **Check it worked** parts of the rule's fix entry. It leaves out **What we did here**.
- A rule with no fix entry still gets a prompt, without those two parts.
- A new file `fix-prompts.md` holds every prompt, grouped by job, with one prompt for a whole job first. The Action has an output for its path.
- The HTML report shows each prompt in a collapsed block that a reader can select and copy. The page stays without script.
- Prompts are built from the report, so they also work in aggregate mode.
- Fix entries are written for the remaining rules. The format and the licence rule of [`docs/catalog.md`](../catalog.md#fix-entries) apply.

### Add-ons

- An add-on has an id, the names of the secrets it reads from the environment, and a function that takes the target and returns findings keyed by its own ids. The catalog's `checks` maps those ids to rules.
- An add-on runs only when the config file names it. One that has no key, is refused or fails is reported as unavailable with the reason, and the run goes on.
- A finding is shown beside the rule it maps to, labeled with its source, in its own words and with its count of affected URLs. It never changes the rule's verdict and is in no count. A finding that no rule maps is listed as unmapped.
- **Ahrefs:** reads `AHREFS_API_KEY`, and takes the id of a Site Audit project in the config file. It asks the Ahrefs API for the issues of the latest crawl and keeps the "AI Discoverability" ones. The README says that it needs a paid plan, uses API units on each run, and reports the state of Ahrefs' last crawl, not of this scan.
- The run log names every host an add-on calls, as it does for the hosted scanners.

### Reports

- The forms and the files stay. In own mode the scanner columns give way to one verdict column, and each row has a "see also" line that names the matching check of each other source, from the catalog.
- New sections: the profiles in use, "Excluded", "Not checked" and, when an add-on ran, its findings.
- `report.json` keeps `schemaVersion: 1`. Every addition is optional, and `rollcall` is a new scanner id.
- The badge counts as today.
- Scanner detail blocks and "Scanners disagree" do not appear in own mode, since there is one scanner.

### Decisions to record

- A new ADR supersedes [ADR 0001](../adrs/0001-aggregate-three-scanners-run-no-checks.md): Rollcall has an own scanner beside the aggregator, built rule-first.
- New ADRs: profiles select rules and exclusions remove them; add-on findings never change a verdict.
- `CLAUDE.md`, `README.md`, `action.yml`, the project site and the Marketplace description stop saying that every verdict comes from another scanner.

## Steps

Each step is one sub-issue with its own plan, and can be released on its own. Step 2 is one sub-issue per profile.

1. **Engine.** Catalog version 2 with `profiles` and `reach` on every rule, the fetch layer, the registry, the config file, page selection, profiles, exclusions, the own-mode reports, the mixed-run notice, the new ADRs, and checks for the `base` rules. `README.md`, `CLAUDE.md`, `action.yml` and the project site describe own mode from this step, and call it a preview until step 2 is done: the report says how many rules have no check yet.
1. **Rules.** The checks of each profile in turn: `content`, `docs`, `app`, `ecommerce`. Then the new rules. The canary change below lands with the first of them, and the word "preview" goes with the last.
1. **Fix prompts.** `fix-prompts.md`, the HTML blocks, and the fix entries that are missing.
1. **Add-ons.** The add-on interface and Ahrefs.

The catalog canary also runs the own scanner on its URL and lists, as information, the rules where its verdict differs from another scanner's.

## Left to the builder

- The catalog schema in detail, and the `profiles`, `reach` and `judges` of each rule.
- The interface of a check and of the fetch layer.
- Request limits, time limits, the default maximum of pages and the cap on pages in a prompt.
- The threshold of each check that needs one, stated in the rule's `judging`.
- The wording of every message, prompt and notice.
- The names of new inputs, flags and outputs, within those given here.
- How a check asks as a named crawler, and which crawlers.
