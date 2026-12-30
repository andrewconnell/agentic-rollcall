# Site Findings and Fix Registry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deal with each of the 20 findings on the project site, and record how each kind of finding is fixed.

**Architecture:** A registry of markdown files under `catalog/fixes/`, checked by a guard in `scripts/`. The site's build step writes the discovery files from content it already has, and prerenders three more pages through the same React app. Three PRs, merged in order, with a live scan read after each.

**Tech Stack:** TypeScript run by Node type stripping, `node --test`, Vite, React, Vitest, Playwright, GitHub Actions.

**Spec:** `docs/specs/issue-032-20261229-site-findings-design.md`

## Global Constraints

- Own words only: no run of four or more words shared with a scanner's text, except file paths, header names and names of standards. Never open `github.com/isagentready/isagentready`.
- No claim on the site or in a file that is not true of this site.
- No email or postal address on any page.
- PR titles use `docs:`, `ci:` or `build:`. No PR cuts a release, and `src/` and `dist/` do not change.
- Prose is unwrapped. Ordered lists use `1.` for every item. Tooling is `.mts`.
- Each commit has `related #32`. This plan is deleted from the branch before a merge.
- PR 1 and PR 2 are squash-merged on green CI. PR 3 waits for Andrew.

## Review Focus

1. A scan of another URL started by hand must not use this site's accept list (Task 2).
2. The skill's digest must match the bytes that are served, not a string from before the write (Task 4).
3. Relative links (`llms.txt`, `#features`) must work from `/about/`, not only from `/` (Task 6).
4. The build without analytics must not say on the privacy page that visits are counted, and the live build must (Task 7).
5. A new dot file in `site/public/` must not reach the live site unnoticed (Task 5).

---

## PR 1: registry and accept list (branch `issue-032-site-findings`)

### Task 1: Log the three issues

- [ ] Search open and closed issues for duplicates, then open: "Serve response headers from a Worker" (the 7 deferred rules), "Decide: offer WebMCP tools on the project site", "Decide: publish a personal agent file". Each names the rules, what blocks them, the choices and a recommendation, and has `related #32`. Record their numbers: the entries and the accept list link to them.

### Task 2: The accept list

**Files:** Create `.github/agentic-rollcall-accept.yml`. Modify `.github/workflows/site-agent-checks.yml`. Test `scripts/site-wiring.test.mts`.

- [ ] **Failing tests**
  - `the accept list of the site parses, and holds only the rules that cannot apply`: `parseAcceptFile(path, text, loadCatalog())` gives exactly `a2a-agent-card`, `agent-search`, `api-catalog`, `auth-md`, `mcp-server-card`, `oauth-protected-resource`, `oauth-server-metadata`, `sdk-or-cli` (sorted).
  - `the accept list is used only for a scan of this site`: the action step's `accept-file` equals `${{ env.URL == 'https://agentic-rollcall.andrewconnell.com/' && '.github/agentic-rollcall-accept.yml' || '' }}`.
- [ ] Write the file and the input; run `npm run test:scripts`, `npm run lint:workflows`, `npm run lint:workflows:security`; commit `ci: accept the rules the site cannot meet`.

### Task 3: The registry

**Files:** Create `scripts/fix-registry.mts`, `scripts/fix-registry.test.mts`, `catalog/fixes/<rule-id>.md` for the 17 rules that are not fixed by PR 2 or 3. Modify `docs/catalog.md`, `docs/adrs/0002-catalog-holds-ids-and-own-words-only.md`, `CLAUDE.md` (repo structure), `.gitattributes`.

**Interfaces:** Produces `NEEDS: readonly string[]` and `checkEntry(file: string, text: string, titles: ReadonlyMap<string, string>): string[]`, which returns one problem per line and an empty list for a good entry. `titles` maps rule id to title.

- [ ] **Failing tests** for `checkEntry`: a good entry gives `[]`; one test each for an unknown rule, a file name that differs from `rule`, a heading that differs from the title, a missing field, an unknown field, a bad `needs`, a missing section, sections out of order, an empty section, and no front matter. Then `every entry in catalog/fixes is valid`, and `catalog/fixes stays out of the action's archive` (reads `.gitattributes`).
- [ ] Implement `checkEntry`; run `node --test scripts/fix-registry.test.mts`.
- [ ] Write the 17 entries. `## Fix` names no path of this repo.
- [ ] Amend the ADR and `docs/catalog.md` (new section "Fix entries"; the licence rule now allows guidance in our own words). Run a four-word overlap check of the entries against the downloaded report's messages.
- [ ] Commit `docs: add a registry of fixes for the rules`. Open the PR, get an independent review, merge on green, run `site-agent-checks.yml` by hand and read the report: 8 rules accepted, 12 still failing.

## PR 2: discovery files (branch `issue-032-discovery-files`)

### Task 4: Generate the files

**Files:** Create `site/src/generate/discovery.ts`, `site/test/discovery.test.ts`. Modify `site/content/site.yml` (`skill: {name, description}`), `site/src/content/types.ts`, `site/src/content/load.ts`, `site/src/generate/head.ts`, `site/tools/prerender.mts`.

**Interfaces:** Produces `AI_CATALOG_PATH = ".well-known/ai-catalog.json"`, `SKILLS_INDEX_PATH = ".well-known/agent-skills/index.json"`, `skillPath(name: string): string`, `renderSkill(data: SiteData): string`, `renderSkillsIndex(data: SiteData, skill: Uint8Array): string`, `renderAiCatalog(data: SiteData): string`. `SiteData` gains `skill: { name: string; description: string }`.

- [ ] Read the current ARD specification before fixing the entry's `type` and identifier form.
- [ ] **Failing tests:** the skill is front matter plus `data.llms` unchanged; the loader rejects a name that is not lowercase words joined by hyphens or is over 64 characters, and a description over 1024; the index has the 0.2.0 `$schema`, `type: "skill-md"`, and a `digest` equal to `sha256:` plus the hash of the given bytes; the catalog has `specVersion`, a host, and one entry whose `url` is the skill's absolute URL; the head has `<link rel="ai-catalog" href="/.well-known/ai-catalog.json">`.
- [ ] Implement; prerender writes the skill, reads its bytes back, then writes the index. Build, and compare the digest with `shasum -a 256`.

### Task 5: Publish and watch them

**Files:** Modify `.github/workflows/site-pages.yml`, `site/tools/monitor/lib.mts`, `site/test/monitor.test.ts`, `site/tools/prerender.mts`, `site/tools/serve.mts` only if a dot path fails, `site/e2e/page.spec.ts`, `scripts/site-wiring.test.mts`, `docs/site.md`. Create `catalog/fixes/ai-catalog.md`, `catalog/fixes/agent-skills-index.md`.

- [ ] **Failing tests:** the upload step has `include-hidden-files: true`; the monitor's `PATHS` has both files; `serves the agent files` in the e2e suite requests all three; `dotEntries(dist: string): string[]` lists the dot paths and the build throws when one is not `.well-known`.
- [ ] Implement, write the two entries, run the site and scripts suites. PR `build(site): publish the agent discovery files`, review, merge on green. After the deploy, fetch the three files, compare the live digest, read the scan: both rules pass.

## PR 3: trust pages (branch `issue-032-trust-pages`)

### Task 6: Render more than one page

**Files:** Create `site/content/pages/{about,contact,privacy}.md`, `site/src/components/TextPage.tsx`, `site/test/pages.test.tsx`. Modify the loader, types, `parse-markdown.ts`, `App.tsx`, `Header.tsx`, `Footer.tsx`, `InlineText.tsx`, `main.tsx`, `entry-server.tsx`, all of `site/src/generate/`, `site/tools/prerender.mts`, `site/vite.config.mts`.

**Interfaces:** `SiteContent.pages: TextPage[]`, with `TextPage { slug: string; title: string; description: string; type: "AboutPage" | "ContactPage" | "WebPage"; blocks: PageBlock[] }` and `PageBlock = { kind: "heading" | "paragraph"; text: string } | { kind: "list"; items: string[] }`. `render(content: SiteContent, slug?: string): string`. `siteHref(href: string): string` turns a relative path or `#fragment` into one that works from every page.

- [ ] **Failing tests:** each page has at least 500 characters of text, its own title, canonical URL, markdown link and JSON-LD type; no page has an email address; the footer of all four pages links to the three; header links on a text page start with `/#`; `sitemap.xml` lists four URLs and `llms.txt` links the three; a page's `index.md` holds every block.
- [ ] Implement; build; check in a browser that each page hydrates with no console error, in both themes and at both widths.

### Task 7: Privacy text, baselines and the entry

- [ ] **Failing tests:** with analytics on, `/privacy/` holds `privacyNote` from `site.yml`; with it off, it says this build counts no visits.
- [ ] Check that the privacy policy URL on the author's site answers 200 before linking to it. Check the state of the shared-consent work, which edits the same analytics files.
- [ ] Add the pages to the e2e axe, overflow and visual specs, update both platforms' baselines and look at each changed image. Add the pages to the monitor. Write `catalog/fixes/trust-pages.md`. Update `docs/site.md`.
- [ ] PR `docs(site): add about, contact and privacy pages`, independent review, green CI, then stop and ask Andrew to review the wording. After the merge, read the scan and close out #32 with the final count.
