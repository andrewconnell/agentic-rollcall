# Readable report: jobs first, and one HTML file — design

- **Issue:** #8
- **Date:** 2026-12-29
- **Status:** approved
- **Mockup:** the two images in [Andrew's comment on #8](https://github.com/andrewconnell/agentic-rollcall/issues/8#issuecomment-8197472513)

## Intent

The scorecard in the job summary is one long page. A reader scrolls past every failure, every warning, every rule and every page to learn what to do. This change puts the answer at the top and folds the rest away. It also adds a full report that opens in a browser.

Issue #8 asks for three things. This design answers each:

| Asked for | Answer |
| --- | --- |
| A better scorecard layout | Jobs at the top, everything else collapsed |
| A richer report beside `scorecard.md` | `report.html` |
| A better badge | No change. It already gives the count and turns red, yellow or green, and a badge has room for little else (Claude's call) |

## Goals

- The job summary answers "how bad is it, and what do I fix?" on the first screen.
- Failures that one piece of work can fix are shown as one job.
- `report.html` is a single file that a reader can open or send to someone.
- Both use the scorecard's own dots: 🔴 fail, 🟡 warn, 🟢 pass, ⚪ skip, ⚫ error.
- Nothing the scorecard shows today is lost.

## Non-goals

- Hosting the report. GitHub Pages stays the caller's choice.
- A blended score ([ADR 0003](../adrs/0003-no-blended-score.md)).
- A change to verdicts, the tally, the badge or `fail-on`.
- Trends between runs.

## Anti-goals

- Fix instructions written by Rollcall, or copied from a scanner. A job has a title only ([ADR 0002](../adrs/0002-catalog-holds-ids-and-own-words-only.md)).
- Titles that fit one site. The catalog serves every caller.

## Approaches

| Decision | Chosen | Considered |
| --- | --- | --- |
| Where the full report lives | A file in the run's artifacts (Andrew) | GitHub Pages: opens from a fixed link, but needs a deploy job and may be public |
| How failures are grouped | A `job` on every catalog rule | By category: "interfaces" holds a third of the rules and mixes unrelated work. By shared message: scanners reword messages |
| How the page is interactive | `<details>` only, no script | Script for filters, as in the mockup: may not run where the file is opened, and scanner text shares the page with it |

The second and third rows are Claude's calls.

## Design

### Jobs in the catalog

`catalog/rules.json` gains a `jobs` list. Each rule names one job:

```json
{
  "jobs": [{ "id": "markdown-output", "title": "Repair the markdown output" }],
  "rules": [{ "id": "markdown-parity", "job": "markdown-output" }]
}
```

- `parseCatalog` rejects a missing or unknown `job`, a duplicate job id and a job that no rule names.
- A job is not a rule. [`docs/catalog.md`](../catalog.md) joins two checks into a rule only when one fix turns both green. A job groups rules that the same person would fix in the same place.
- A row in `report.json` gains an optional `job`. `schemaVersion` stays `1`.
- An accept file still names rules, never jobs.

In this order:

| Id | Title | Rules |
| --- | --- | --- |
| `crawler-access` | Let crawlers and agents in | `bot-http-access`, `ai-crawlers-allowed`, `no-login-wall`, `login-wall-alternative`, `no-bot-interference`, `indexing-allowed` |
| `server-responses` | Correct the server responses and headers | `https`, `missing-pages-return-404`, `redirects-are-simple`, `cache-headers`, `link-headers`, `hsts`, `content-security-policy`, `nosniff`, `frame-protection`, `referrer-policy` |
| `crawler-policy` | State the crawler and content policy | `robots-txt`, `ai-crawler-rules`, `training-crawler-policy`, `content-signals`, `content-usage`, `shared-training-token`, `tdmrep`, `ai-txt`, `web-bot-auth` |
| `llms-txt` | Publish a complete llms.txt | `llms-txt`, `llms-txt-structure`, `llms-txt-links-resolve`, `llms-txt-size`, `llms-txt-links-markdown`, `llms-txt-coverage`, `llms-txt-pointer-html`, `llms-txt-pointer-markdown` |
| `markdown-output` | Repair the markdown output | `markdown-negotiation`, `markdown-urls`, `markdown-parity`, `markdown-complete`, `markdown-size`, `bulk-data-kept-out`, `tabbed-content-size`, `tabbed-content-headings`, `markdown-links-portable`, `markdown-code-fences` |
| `page-weight` | Make pages easy to read in one fetch | `server-rendered-content`, `html-text-size`, `html-download-size`, `content-starts-early` |
| `page-templates` | Fix the page templates | `document-title`, `heading-order`, `semantic-landmarks`, `page-language`, `image-alt-text`, `link-text`, `aria-hidden-use`, `content-dates`, `docs-pages-structured`, `author-attribution`, `form-labels`, `form-autocomplete`, `button-names`, `keyboard-access`, `widget-state` |
| `structured-data` | Correct the structured data | `structured-data-valid`, `structured-data-page-type`, `structured-data-linked`, `faq-structured-data`, `site-identity` |
| `site-pages` | Add the pages agents look for | `sitemap`, `developer-docs-linked`, `pricing-page`, `trust-pages`, `sdk-or-cli` |
| `sign-in` | Publish the sign-in metadata | `oauth-server-metadata`, `oauth-protected-resource`, `oauth-chain-complete`, `auth-md` |
| `discovery-files` | Publish the agent discovery files | `api-catalog`, `ai-catalog`, `agent-skills-index`, `dns-aid`, `a2a-agent-card`, `personal-agent-protocol`, `agent-search`, `nlweb-ask` |
| `mcp-server` | Finish the MCP server | `agent-task-access`, `mcp-server-responds`, `mcp-server-card`, `mcp-server-card-complete`, `mcp-apps` |
| `api` | Describe the API | `openapi-published`, `openapi-detail`, `openapi-works`, `api-errors`, `api-rate-limits`, `cors-policy` |
| `webmcp` | Offer page actions through WebMCP | `webmcp-tools`, `webmcp-coverage`, `webmcp-form-descriptions`, `webmcp-safe-submit`, `webmcp-tool-safety` |
| `payments` | Support agent payments | `agent-checkout`, `acp`, `ucp`, `x402`, `mpp`, `ap2` |

### Order and severity

- A job shows when at least one of its rules fails and is not accepted. It lists those rules only.
- Its severity is the highest severity among them.
- Jobs sort by severity, then in the order of the `jobs` list.

The 2026-12-29 scan of `andrewconnell.com` has 16 failures, which become 8 jobs:

| Job | Severity | Failing rules |
| --- | --- | --- |
| Let crawlers and agents in | 🔴 High | 1 |
| Correct the server responses and headers | 🟡 Medium | 1 |
| Repair the markdown output | 🟡 Medium | 2 |
| Fix the page templates | 🟡 Medium | 2 |
| Add the pages agents look for | 🟡 Medium | 2 |
| Publish the sign-in metadata | 🟡 Medium | 3 |
| Publish the agent discovery files | ⚪ Low | 4 |
| Offer page actions through WebMCP | ⚪ Low | 1 |

With `ai-crawlers-allowed` in the accept file, that is 15 failures in 7 jobs.

The mockup shows six jobs with titles written by hand for that scan. The real report uses the catalog's titles.

### The scorecard and the job summary

`scorecard.md` keeps its name and stays the source of the job summary. Its new order:

1. Title: how many rules fail, on which site, in how many jobs.
1. Tally, and where the full report is.
1. One line per scanner, including `unavailable` and unanswered URLs.
1. **Fix first**: a table of jobs with severity and rule count.
1. Collapsed `<details>`: the failing rules of each job with messages, links and pin notes, then Warnings, Accepted, Scanners disagree, All rules, Unmapped checks, Pages to fix, and each scanner's detail.

- A section with nothing to show is left out, as today.
- Under GitHub's size limit, `renderSummary` keeps the parts above the collapsed ones, then the accepted rules.
- The heading "Fix first" stays, because the `fail-on` error names it.
- The CLI prints the parts above the collapsed ones, and then the paths of the files. Raw `<details>` tags are hard to read in a terminal.

### The HTML report

A new pure module, `src/render/html.ts`, renders `report.html` from the same `Report`, catalog and scanner detail.

- It follows the mockup, plus the states that scan did not have: accepted rules with their reasons, scanner disagreements, the † mark, ⚫ errors, unmapped checks, an unavailable scanner, unanswered URLs and a run with no failures.
- Each category under "All rules" is a `<details>`, open when it holds a failure. It lists failures first. This replaces the mockup's filter buttons.
- "Pages to fix" lists each page once, with the rules it fails and the rules it warns on, the pages with the most failures first. The mockup has a column per rule, which does not fit a page that fails ten rules, and shows percentages that the report does not hold as data. The list has no cap, so a reader does not need `failing-pages.md`. That file stays for existing callers.
- The file loads nothing from the network. Styles are inline. The font is the Latin subset of Sora (33 KB, SIL Open Font License), kept in `assets/` with its licence. The tool reads it when it runs, as it reads `package.json`, so `dist/` does not grow.

Scanner text is not trusted:

- One escaping function, safe in text and in a quoted attribute. Every link goes through `webUrl`.
- A `Content-Security-Policy` meta tag allows inline styles and the embedded font, and nothing else.
- Tests render hostile messages, titles and URLs.

`renderDetail` returns markdown today, which the HTML page cannot use. Each adapter returns structured detail (a heading with a table or a list), and each renderer writes its own form.

### Inputs and outputs

- No new input.
- A new output, `report-html`: the path of `report.html`.

### Getting the file to a reader

The action writes `report.html` into `output-dir`. The caller's workflow uploads it, as it does the other files. `examples/weekly-scan.yml` already pins `actions/upload-artifact` v7, which can upload one file without a zip, so a browser can open it from the run page. The example gains a step:

```yaml
- name: Keep the readable report
  if: always()
  uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
  with:
    path: agentic-rollcall/report.html
    archive: false
```

- With `archive: false` the artifact takes the name of the file.
- The summary is written before the upload, so it cannot link to the artifact itself. It links to the run's page and names the file. The words say "if your workflow keeps it", because the action cannot know.

## Order of work

1. Catalog: `jobs`, `job`, validation, tests and `docs/catalog.md`.
1. Report: `job` on each row, and a pure `jobsOf(report)` that both renderers use.
1. Adapters: structured detail, with the scorecard unchanged. The snapshot proves it.
1. Scorecard, job summary and CLI output in the new order.
1. `report.html`, its output and its tests.
1. README, `action.yml`, the example workflow and an ADR for jobs. Then `npm run build` and commit `dist/`.

Branch: `issue-008-readable-report`. The pull request title starts with `feat:`. `scorecard.md` changes shape, so the pull request says so for callers who read it by machine.

## To check while building

- `report.html` opens from the run page with its embedded font and styles.

## References

- Issue: [#8](https://github.com/andrewconnell/agentic-rollcall/issues/8)
- [GitHub: uploading and downloading non-zipped artifacts](https://github.blog/changelog/2026-02-26-github-actions-now-supports-uploading-and-downloading-non-zipped-artifacts/)
- [`docs/specs/issue-003-20261229-accept-list-design.md`](issue-003-20261229-accept-list-design.md)
