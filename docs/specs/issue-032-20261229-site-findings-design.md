# Fix the project site's findings and record each fix — design

- **Issue:** [#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)
- **Date:** 2026-12-29
- **Report:** [run 52627757973](https://github.com/andrewconnell/agentic-rollcall/actions/runs/52627757973), a scan of `https://agentic-rollcall.andrewconnell.com/` with 19 failing rules and 1 warning

## Intent

Andrew wants every finding of this report dealt with: the obvious ones fixed, and the ones that need a ruling logged. He also wants a registry of the fixes. Later it can give a person who runs Rollcall a prompt for each finding, and it may become a collection of skills in a plugin.

## Goals

- Each of the 20 findings ends in one of four states: fixed, accepted with a reason, waiting for a ruling in its own issue, or deferred.
- `catalog/fixes/` has one file for each of the 20 rules, written so that a stranger's agent could act on it.
- The live scan confirms each fix. A fix is not done until the scan after the deploy shows the rule green.

## Non-goals

- Response headers and markdown on request. They need a server, and the site stays on GitHub Pages. One issue groups them.
- Entries for the other rules in the catalog.
- The prompt feature, the skills and the plugin. The registry only has to make them easy.
- The same fixes on the other project sites.

## Anti-goals

- Publishing a file that claims something the site does not have, such as OAuth metadata for a site with no sign-in, to turn a rule green.
- Accepting a rule that was only put off. A deferred rule stays red.
- Copying a scanner's text into the registry ([ADR 0002](../adrs/0002-catalog-holds-ids-and-own-words-only.md)).

## The findings

| Rule | Outcome | What happens |
| --- | --- | --- |
| `trust-pages` | Fix | Add about, contact and privacy pages |
| `ai-catalog` | Fix | Publish `/.well-known/ai-catalog.json` |
| `agent-skills-index` | Fix | Publish one skill and its index |
| `sdk-or-cli` (warning) | Accept | The check wants an SDK and a CLI. Rollcall has a CLI and no SDK |
| `oauth-server-metadata`, `oauth-protected-resource`, `auth-md` | Accept | The site has no sign-in and no protected resource |
| `api-catalog` | Accept | The site has no API |
| `mcp-server-card` | Accept | The site has no MCP server |
| `a2a-agent-card` | Accept | The site runs no agent |
| `agent-search` | Accept | A static site has no search endpoint |
| `webmcp-tools` | Ruling | Own issue. Recommendation: accept, because the page has no form or action beyond copy buttons and the API is still changing |
| `personal-agent-protocol` | Ruling | Own issue. Recommendation: accept until personal agents are known to read the file |
| `link-headers`, `markdown-negotiation`, `hsts`, `content-security-policy`, `nosniff`, `frame-protection`, `referrer-policy` | Defer | One issue, "needs a Worker". Andrew is open to a Worker later |

After this work the scan should show 9 failing rules: the 7 deferred and the 2 that wait for a ruling.

## Approaches

| Decision | Chosen | Considered |
| --- | --- | --- |
| Hosting | Stay on GitHub Pages; group the header rules for later | Move to Cloudflare Workers; proxy Pages through Cloudflare, which can break Pages' certificate renewal |
| Shape of the registry | One markdown file per rule | Fields in `rules.json` (long prose in JSON, and each edit rebuilds `dist/`); one running log (someone must restructure it later) |

Andrew chose both rows. Everything below is Claude's call unless it says otherwise.

## Design

### The registry

`catalog/fixes/<rule-id>.md`:

```markdown
---
rule: trust-pages
description: Use when a scan says that a site does not say who is behind it.
applies: Every public site.
needs: content
---

# The site says who is behind it

## Fix

## Check it worked

## What we did here
```

- `rule` is an id in `catalog/rules.json` and matches the file name. The heading is the rule's title.
- `description` says when to use the entry, in the form that a skill's description takes.
- `applies` says which sites the rule is for, so that a reader can stop and accept the rule instead.
- `needs` is one of `content` (add or change pages), `files` (publish a static file), `headers` (control responses), `server` (run something) or `decision` (the owner must choose).
- **Fix** speaks to an agent that works on somebody else's site. It names no path of this repo. Where hosts differ, it says what to do on a static host, at a CDN and on a server.
- **Check it worked** has a command and its expected result.
- **What we did here** is the only section about this site: the outcome, the reason and a link to the PR or issue. It comes last, so a tool can cut it off.
- An entry for a fix we did not make says so in its last section, and does not claim to be tested.

A plugin would hold one skill per `job`, not one per rule: the catalog already groups the rules into jobs, and the entries of a job become that skill's reference files. The registry stores no job, because `rules.json` has it.

A guard test in `scripts/` fails when an entry names an unknown rule, its file name or heading does not match, a field or section is missing, or `needs` has another value. It does not require an entry for every rule. `docs/catalog.md` describes the format. [ADR 0002](../adrs/0002-catalog-holds-ids-and-own-words-only.md) and `docs/catalog.md` say today that fix guidance is only a link, so the same PR amends both: guidance may also be an entry in our own words. The rule against copying a scanner's text stays. `.gitattributes` keeps `catalog/fixes` out of the action's archive, and the npm package's `files` list already leaves it out.

### Accept list

`.github/agentic-rollcall-accept.yml` holds the 8 accepted rules with their reasons, and `site-agent-checks.yml` passes it as `accept-file`. The workflow can scan another URL by hand. The list describes this site alone, so the workflow passes it only when it scans this site.

### Trust pages

`/about/`, `/contact/` and `/privacy/`, each with at least 500 characters of real text, linked from the footer of every page. The text is in `site/content/`, and the build prerenders each page with the same header, footer, theme and head tags as the home page. Each has a markdown version, a place in `sitemap.xml` and `llms.txt`, and JSON-LD of type `AboutPage`, `ContactPage` or `WebPage`.

- **About:** what the project is, who maintains it, and that it is independent of the three scanners.
- **Contact:** GitHub issues for bugs and questions, the security policy for vulnerabilities, and the author's site. No email or postal address is published.
- **Privacy:** a short page, not a second policy. It says what this site records and what the action sends to the scanners, and links to the privacy policy on the author's site. What it says about analytics comes from the same `site.yml` text as the footer note, so a change to the site's analytics changes both.

Andrew reviews the wording of the three pages in the PR before it merges, because they speak for him.

### Discovery files

- The build writes `/.well-known/agent-skills/index.json` and one skill, `add-agentic-rollcall`, made from the runbook in `site/content/llms.txt`, so the two cannot drift. The index follows version 0.2.0 of the discovery draft, with a SHA-256 digest computed from the file as written.
- `/.well-known/ai-catalog.json` lists that skill. The head of the home page links to the catalog. The matching `Link` header is one of the deferred rules.
- `site-pages.yml` sets `include-hidden-files: true`. Without it, the Pages upload drops every folder whose name starts with a dot, and the files would exist in the build but not on the live site.
- The daily site monitor also checks that both files answer.

## Order of work

1. Log the three issues: "needs a Worker", WebMCP and the personal agent file.
1. Registry format, its test, the accept list, and the entries for the accepted, deferred and undecided rules.
1. Discovery files, with their two entries.
1. Trust pages, with their entry.

Each step after the first is its own PR. After each merge, a scan is read: the one that follows the deploy, or, for the registry PR, which deploys nothing, a run of `site-agent-checks.yml` started by hand. A rule that should have changed and did not is fixed before the next step. A PR is squash-merged when CI is green, except the trust pages, which wait for Andrew. No PR here cuts a release: the titles are `docs:`, `ci:` or `build:`.

## Risks

- `isagentready.com` may want the `Link` header as well as the head link for `ai-catalog`. If the rule stays red for that alone, it joins the deferred group.
- Three more pages mean that page-level checks run on four pages instead of one, and can find something new. A new finding is handled the same way, with its own entry.
- `include-hidden-files` publishes any dot file in `site/dist`. A test checks that `.well-known` is the only one.

## Left to the builder

- How the site renders more than one page, and where the page text lives within `site/content/`.
- The names of functions, tests and files that this document does not name.
