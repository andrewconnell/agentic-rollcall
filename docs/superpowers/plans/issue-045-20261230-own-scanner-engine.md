# Own scanner engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add own mode (`scanners: rollcall`): an engine that judges a site itself against the catalog, with page selection, profiles, exclusions, the base rules' checks and the current reports.

**Architecture:** Each catalog rule has one check module under the same id in `src/rules/`. A shared fetcher downloads each resource once per run. The engine is an `Adapter` with the id `rollcall` whose check ids are rule ids, so `consolidate`, the accept list and the renderers need additions, not a second path. Which rules run is decided once, by a pure function, before any request.

**Tech Stack:** TypeScript (erasable syntax, `strict`), Node 24, Vitest with the 100% coverage gate, esbuild bundles in `dist/`, `yaml`, and one new bundled package: `node-html-parser` (MIT), pinned exactly in `devDependencies`.

**Spec:** [`docs/specs/issue-044-20261230-own-scanner-design.md`](../../specs/issue-044-20261230-own-scanner-design.md). This plan is step 1 of its "Steps" ([#45](https://github.com/andrewconnell/agentic-rollcall/issues/45), epic [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)).

## Global Constraints

- Never open or copy from `github.com/isagentready/isagentready`. A check follows the standards in its rule's `references` and the rule's own `description`. Messages are in our own words.
- Where a threshold below differs from the rule's `description` in `catalog/rules.json`, the description wins. Note the difference in the commit body.
- The default of `scanners` stays `isitagentready,isagentready,afdocs`. Aggregate-mode snapshots in `test/render/__snapshots__/` must not change unless a task says so.
- `report.json` keeps `schemaVersion: 1`. Every addition is optional.
- A check that cannot run gives `error`. Nothing in own mode fails a run except a failing rule under `fail-on: fail`, or a wrong input.
- An input mistake stops the run before any request: CLI exit `2`, Action `::error::` and exit `1`.
- Data from outside (config file, responses, HTML) is `unknown` or a declared interface, narrowed before use. No `any` without a `// reason:` comment.
- Relative imports name the `.ts` file. `npm run test:coverage` stays at 100%.
- After any change under `src/` or `catalog/`: `npm run build`, and commit `dist/` with it.
- Commit messages are Conventional Commits with the footer `related #45`. Ordered lists in markdown use `1.` for every item.
- Work is committed on `claude/determined-fermi-ktiqpi`.
- Out of scope here (later steps): DNS lookups, add-ons and the `addons` config key, fix prompts, checks for non-base rules, new rules.

## Review Focus

- **A sitemap that is an index of sitemaps, or is gzipped.** An index is followed, to a depth of 2. A `.gz` sitemap is refused with a message that says so; the scanner is then unavailable, not crashed. (Task 3)
- **A listed page that is not HTML or redirects to another origin** (a PDF, a login host). Page checks give `skip` with a message that names the content type or the other origin. (Task 5)
- **A response that never ends, or is very large.** The request stops at 20 seconds or 5 MB, the checks that needed it give `error`, and the run goes on. (Task 4)
- **`robots.txt` as real sites write it:** a byte order mark, CRLF, `user-agent` in any case, several `User-agent` lines over one group, comments, an empty `Disallow:`. (Task 6)
- **Malformed HTML:** unclosed tags, two `<title>` elements, no `<html>`. No check throws; each gives its verdict from what the parser found. (Task 8)

---

## File structure

| File | Responsibility |
| --- | --- |
| `src/types.ts` | New ids and shapes: `rollcall`, `Profile`, `Reach`, own-mode report block |
| `src/catalog.ts` | Catalog version 2 validation |
| `catalog/rules.json` | `profiles`, `reach`, `judges` on every rule; `"version": 2` |
| `src/own/config.ts` | Read and check the `config` file |
| `src/own/patterns.ts` | Wildcard and regex path patterns |
| `src/own/pages.ts` | Page list from a list, a sitemap, filters and a sample |
| `src/own/fetcher.ts` | The fetch layer |
| `src/own/select.ts` | Which rules run, are excluded or are not checked |
| `src/own/check.ts` | The `Check` interface, `Page`, HTML helpers |
| `src/own/robots.ts` | `robots.txt` parser, shared by checks and later steps |
| `src/rules/<rule-id>.ts` | One check per rule |
| `src/rules/index.ts` | The registry |
| `src/adapters/rollcall.ts` | The engine as an `Adapter` |
| `src/inputs.ts`, `src/run.ts`, `src/cli.ts`, `src/main.ts`, `action.yml` | Inputs, wiring, outputs |
| `src/consolidate.ts`, `src/accept.ts`, `src/render/*` | Report additions |
| `test/own/*`, `test/rules/*`, `test/adapters/rollcall.test.ts` | Tests, mirroring `src/` |

---

### Task 1: Catalog version 2

**Files:**
- Modify: `src/types.ts`, `src/catalog.ts`, `catalog/rules.json`, `docs/catalog.md`
- Test: `test/catalog.test.ts`, `test/types.test.ts`

**Interfaces:**
- Produces, in `src/types.ts`:

```ts
export type ScannerId = 'isitagentready' | 'isagentready' | 'afdocs' | 'rollcall';
export const SCANNER_IDS: readonly ScannerId[];        // the four, rollcall last
export const DEFAULT_SCANNERS: readonly ScannerId[];   // the first three
export type Profile = 'content' | 'docs' | 'ecommerce' | 'app';
export const PROFILE_IDS: readonly Profile[];
export type Reach = 'local' | 'public' | 'browser' | 'hosted';
// CatalogRule gains:
//   profiles: Array<'base' | Profile>;   reach: Reach;   judges: Scope;
```

- Produces, in `src/catalog.ts`: `ruleFor(catalog, 'rollcall', checkId)` returns the rule whose `id` is `checkId`. `checks` may not hold a `rollcall` key.

- [ ] **Step 1: Write failing tests in `test/catalog.test.ts`**

Each asserts on the message `parseCatalog` throws, or that it does not throw:
  - `profiles` missing, empty, holding an unknown name, holding a name twice, or holding `base` beside another name: `rule 'x': profiles must be base, or a list of content, docs, ecommerce, app`.
  - `reach` not one of the four: `rule 'x': reach must be one of local, public, browser, hosted`.
  - `judges` not `site` or `page`: `rule 'x': judges must be one of site, page`.
  - `checks: {}` is now valid.
  - `checks: { rollcall: ['a'] }`: `checks has unknown scanner 'rollcall'`.
  - `ruleFor(catalog, 'rollcall', 'sitemap')?.id === 'sitemap'`, and `undefined` for an id no rule has.
  - `loadCatalog().version === 2`.

- [ ] **Step 2: Run `npx vitest run test/catalog.test.ts`.** Expected: the new tests fail.

- [ ] **Step 3: Change `src/types.ts` and `src/catalog.ts`** to the interfaces above. Every place that iterated `SCANNER_IDS` to mean "the scanners a catalog maps" (`checkProblems`, the owners loop, `catalogDrift`, `unmappedChecks`, `parsePin`'s mapped-check test) uses `DEFAULT_SCANNERS`, or handles `rollcall` as Task 9 says.

- [ ] **Step 4: Edit `catalog/rules.json`.** Set `"version": 2` and add the three fields to every rule, by these tables. Read each rule's description first; where a table is plainly wrong for a rule, follow the description and say so in the commit body.

`profiles` is `["base"]` for exactly these rules: `robots-txt`, `sitemap`, `llms-txt`, `llms-txt-structure`, `https`, `bot-http-access`, `ai-crawlers-allowed`, `indexing-allowed`, `missing-pages-return-404`, `server-rendered-content`, `document-title`, `heading-order`, `semantic-landmarks`, `page-language`, `image-alt-text`, `link-text`, `hsts`, `content-security-policy`, `nosniff`, `frame-protection`, `referrer-policy`.

For the other rules, "every kind" means `["content", "docs", "ecommerce", "app"]`:

| Rules | `profiles` |
| --- | --- |
| The rest of job `crawler-policy`; `trust-pages`; `llms-txt-links-resolve`, `llms-txt-size`; `redirects-are-simple`, `cache-headers`; the rest of job `crawler-access`; the rest of job `page-weight`; `aria-hidden-use` | every kind |
| `llms-txt-links-markdown`, `llms-txt-coverage`, `llms-txt-pointer-html`, `llms-txt-pointer-markdown`; `docs-pages-structured`; job `markdown-output` except the two below | `docs` |
| `markdown-negotiation`, `markdown-urls`; `content-dates`; `agent-search`, `nlweb-ask` | `content`, `docs` |
| `author-attribution` | `content` |
| `developer-docs-linked`, `sdk-or-cli`, `link-headers`, `agent-skills-index` | `docs`, `app` |
| `pricing-page` | `ecommerce`, `app` |
| `structured-data-valid`, `structured-data-page-type`, `structured-data-linked`, `site-identity` | `content`, `docs`, `ecommerce` |
| `faq-structured-data` | `content`, `ecommerce` |
| `form-labels`, `form-autocomplete`, `button-names`, `keyboard-access`, `widget-state`; job `webmcp` | `ecommerce`, `app` |
| The rest of job `discovery-files`; jobs `mcp-server`, `api`, `sign-in` | `app` |
| Job `payments` | `ecommerce` |

`reach` is `local` except:

| `reach` | Rules |
| --- | --- |
| `public` | `https`, `hsts`, `content-security-policy`, `nosniff`, `frame-protection`, `referrer-policy`, `cache-headers`, `link-headers`, `bot-http-access`, `no-bot-interference`, `dns-aid`, `cors-policy`, `api-rate-limits` |
| `browser` | `webmcp-tools`, `webmcp-coverage`, `webmcp-tool-safety`, `keyboard-access`, `widget-state`, `mcp-apps` |

`judges` is the rule's `scope`, except:

| `judges` | Rules |
| --- | --- |
| `page` | `indexing-allowed`, `document-title`, `heading-order`, `semantic-landmarks`, `page-language`, `image-alt-text`, `link-text`, `aria-hidden-use`, `content-dates`, `docs-pages-structured`, `form-labels`, `form-autocomplete`, `button-names`, `keyboard-access`, `widget-state`, `author-attribution`, `structured-data-valid`, `structured-data-page-type`, `structured-data-linked`, `faq-structured-data`, `webmcp-form-descriptions`, `webmcp-safe-submit` |
| `site` | `missing-pages-return-404` |

- [ ] **Step 5: Add to `test/catalog.test.ts`:** the set of rules with `profiles: ['base']` equals the list in Step 4; every job's every rule has the three fields (covered by `loadCatalog()` not throwing).

- [ ] **Step 6: Update `docs/catalog.md`:** the three fields in "The shape of a rule" and its table (how to choose each value, in the words of the spec's "The catalog" section), and a section "What a hosted service would check" that points to the rules with `reach: hosted` and names no count.

- [ ] **Step 7: Run `npm run typecheck && npx vitest run`.** Fix every compile error the wider `ScannerId` causes with the smallest change; rendering of `rollcall` comes in Task 9. Expected: pass, snapshots unchanged.

- [ ] **Step 8: `npm run build`, then commit** `feat: add profiles, reach and judges to the catalog`.

---

### Task 2: Own-mode inputs and the config file

**Files:**
- Create: `src/own/config.ts`, `src/own/patterns.ts`, `examples/rollcall.yml`
- Modify: `src/inputs.ts`, `scripts/examples.test.mts`
- Test: `test/own/config.test.ts`, `test/own/patterns.test.ts`, `test/inputs.test.ts`

**Interfaces:**
- Produces:

```ts
// src/own/patterns.ts
export function compilePattern(pattern: string): (path: string) => boolean;   // throws Error on a pattern that does not compile

// src/own/config.ts
export interface Exclusion { rule: string; reason: string }
export interface SitemapSource { url: string; include: string[]; exclude: string[]; sample: number | null }
export interface OwnOptions {
  site: string;                        // an origin, with a trailing slash
  profiles: Profile[] | 'all';
  dns: string[];
  pages: { list: string[]; sitemap: SitemapSource | null };   // absolute URLs on `site`
  exclude: Exclusion[];
  maxPages: number;                    // default 200
  local: boolean;                      // `site` is a private or local address
}
export function parseOwnConfig(path: string, content: string, catalog: Catalog): RawOwnConfig;

// src/inputs.ts: RawInputs gains `config: string; profile: string`; Options gains `own: OwnOptions | null`
```

- Pattern rules: an entry that starts and ends with `/` (and is longer than 2) is a regular expression over the URL's path. Any other entry is a wildcard: `**` matches any characters, `*` any characters except `/`, everything else literally, anchored at both ends.
- Config keys: `site`, `profiles`, `dns`, `pages` (`list`, `sitemap` with `url`, `include`, `exclude`, `sample`), `exclude` (`rule`, `reason`), `max-pages`. An unknown key at any level is an error in the style of `accept.ts` (`config: <path>: unknown key 'x'`), and no message echoes file content beyond a key, a rule id or a profile name.

- [ ] **Step 1: Write failing tests.**
  - `patterns.test.ts`: `/blog/**` matches `/blog/a/b` and not `/blogs`; `/blog/*` matches `/blog/a` and not `/blog/a/b`; `/^\/docs\/v[0-9]+\//` matches `/docs/v2/x`; `/(/` throws.
  - `config.test.ts`: one test per error of the spec's list (file not a mapping, wrong shape of each key, unknown profile, unknown rule under `exclude`, rule listed twice, empty reason, pattern that does not compile, `sample` or `max-pages` not a positive integer, `site` not an http(s) origin or carrying credentials, a `pages.list` entry on another origin). A full valid file parses to the expected object, with relative entries resolved against `site`.
  - `inputs.test.ts`:
    - `scanners: ''` still gives the three.
    - `scanners: rollcall` with a local URL is accepted; `rollcall,isagentready` with a local URL is refused with the existing message.
    - `config` without `rollcall` among the scanners: `config: needs scanners to include rollcall`.
    - `scanners: rollcall`, no `urls`, config with `site`: `options.urls` is `[site]` and `own.pages` comes from the file.
    - `scanners: rollcall`, `urls` and a config with `pages`: `own.pages.list` is the `urls`, `own.pages.sitemap` is `null`.
    - `scanners: rollcall`, 25 `urls`: accepted (no limit of 10). `rollcall,afdocs` with 11 `urls`: refused as today.
    - A `urls` entry on another origin than `site`: `urls: '<entry>' is not on <site>`.
    - `profile: content,ecommerce` wins over the file's `profiles`; `profile: all` gives `'all'`; `profile: shop` is `profile: unknown profile 'shop', use content, docs, ecommerce, app, all`. Neither given: `'all'`.
    - No `urls` and no `site`: `urls: give at least one URL`.

- [ ] **Step 2: Run the three test files.** Expected: fail.

- [ ] **Step 3: Implement** `compilePattern`, `parseOwnConfig` and the `parseInputs` changes. `parseInputs` builds `OwnOptions` only when `rollcall` is named. `isLocalHost` decides `local`.

- [ ] **Step 4: Add `examples/rollcall.yml`,** the spec's example without `addons`, and update `scripts/examples.test.mts` so it counts and checks the new example (it must parse with `parseOwnConfig`'s rules: valid YAML, known keys).

- [ ] **Step 5: Run `npx vitest run && npm run test:scripts`.** Expected: pass.

- [ ] **Step 6: Commit** `feat: read the own scanner's inputs and config file`.

---

### Task 3: Page selection

**Files:**
- Create: `src/own/pages.ts`
- Test: `test/own/pages.test.ts`

**Interfaces:**
- Consumes: `OwnOptions`, `compilePattern`, `Fetcher` (Task 4; the tests pass a stub with the same shape: `get(url) => Promise<{ status: number; body: string }>`).
- Produces: `export async function selectPages(own: OwnOptions, fetcher: Pick<Fetcher, 'get'>): Promise<string[]>`. It throws `Error` with a plain reason when a sitemap cannot be used.

Rules the tests pin:
  - The result is the list, then the sitemap's matches, without repeats (`sameUrl`), cut to `maxPages`.
  - Sitemap URLs are read from `<loc>` elements, with XML entities decoded. A `<sitemapindex>` is followed to a depth of 2. Entries on another origin than `site` are dropped.
  - `include` empty means every path; a path is kept when it matches any `include` and no `exclude`.
  - `sample: n`: group the kept URLs by first path segment, sort each group, and take from the groups in turn (round robin over the sorted group names) until `n`. The same input gives the same pages.
  - A sitemap URL that ends in `.gz`: throws `the sitemap <url> is gzipped, which is not supported`. A status other than 200: throws `the sitemap <url> answered <status>`. No `<loc>` at all: throws `the sitemap <url> lists no pages`.
  - When neither a list nor a sitemap is given, the result is `[site]`.

- [ ] **Step 1: Write the failing tests** for each rule above.
- [ ] **Step 2: Run `npx vitest run test/own/pages.test.ts`.** Expected: fail.
- [ ] **Step 3: Implement `selectPages`.**
- [ ] **Step 4: Run it again.** Expected: pass.
- [ ] **Step 5: Commit** `feat: choose pages from a list or a filtered sitemap`.

---

### Task 4: The fetch layer

**Files:**
- Create: `src/own/fetcher.ts`
- Test: `test/own/fetcher.test.ts`

**Interfaces:**
- Consumes: `Deps` (`fetch`, `sleep`, `startTimer`).
- Produces:

```ts
export interface FetchVariant { accept?: string; userAgent?: string }
export interface Fetched {
  url: string; finalUrl: string; status: number;
  headers: Headers;                 // of the final response
  body: string;                     // at most 5 MB
  truncated: boolean;
  redirects: Array<{ from: string; to: string; status: number }>;
}
export interface Fetcher { get(url: string, variant?: FetchVariant): Promise<Fetched> }
export function createFetcher(deps: Deps, version: string): Fetcher;
export const USER_AGENT: (version: string) => string;
// `agentic-rollcall/<version> (+https://agentic-rollcall.andrewconnell.com/)`
```

Values: 4 requests at once; 100 ms between requests to one host; 20 seconds per request; 5 MB per body; at most 10 redirects, followed by hand (`redirect: 'manual'`) so the chain is recorded. `get` rejects with `Error` on a network error, a timeout (`no answer within 20 seconds`) or too many redirects.

- [ ] **Step 1: Write failing tests** with a stub `deps.fetch`:
  - Two `get` calls for the same URL and variant make one request; a different `accept` or `userAgent` makes a second.
  - A rejected request is also kept: the second call rejects without a new request.
  - A 301 chain of two is followed and recorded; an 11th redirect rejects.
  - A body over 5 MB is cut and `truncated` is `true`.
  - A request that never answers rejects with the timeout message when the stub timer fires.
  - Never more than 4 requests in flight (count in the stub); `deps.sleep(100)` is called between two requests to one host.
  - The default `User-Agent` is `USER_AGENT(version)`; a variant's `userAgent` replaces it.
- [ ] **Step 2: Run `npx vitest run test/own/fetcher.test.ts`.** Expected: fail.
- [ ] **Step 3: Implement `createFetcher`.**
- [ ] **Step 4: Run it again.** Expected: pass.
- [ ] **Step 5: Commit** `feat: add the own scanner's fetch layer`.

---

### Task 5: Rule selection, the check interface and the engine

**Files:**
- Create: `src/own/select.ts`, `src/own/check.ts`, `src/rules/index.ts`, `src/adapters/rollcall.ts`
- Modify: `src/types.ts` (`ScanInput` gains `own: OwnOptions | null`)
- Test: `test/own/select.test.ts`, `test/own/check.test.ts`, `test/adapters/rollcall.test.ts`

**Interfaces:**
- Produces:

```ts
// src/own/select.ts
export type NotCheckedReason = 'public' | 'browser' | 'hosted' | 'no-check';
export interface Selection {
  run: CatalogRule[];
  excluded: Exclusion[];                                   // in the file's order
  notChecked: Array<{ rule: string; why: NotCheckedReason }>;
  leftOut: number;                                         // rules outside the profiles
  unusedExclusions: string[];                              // excluded, but outside the profiles
}
export function selectRules(
  catalog: Catalog, own: OwnOptions, hasCheck: (ruleId: string) => boolean,
): Selection;

// src/own/check.ts
export interface Finding { status: Status; message: string }
export interface Page { url: string; response: Fetched; html: HTMLElement | null }   // null when not HTML
export interface SiteContext { site: string; fetcher: Fetcher; pages: string[] }
export type Check =
  | { rule: string; judges: 'site'; run(ctx: SiteContext): Promise<Finding> }
  | { rule: string; judges: 'page'; run(page: Page, ctx: SiteContext): Promise<Finding> };
export function visibleText(root: HTMLElement): string;    // without script, style, template, noscript

// src/rules/index.ts
export const CHECKS: ReadonlyMap<string, Check>;

// src/adapters/rollcall.ts
export function rollcallAdapter(checks: ReadonlyMap<string, Check>, catalog: Catalog, version: string): Adapter;
```

- `selectRules` order of decisions for a rule: outside the profiles (counted in `leftOut`); excluded; `reach` `browser` or `hosted` (not checked); `reach: public` with `own.local` (not checked, `public`); no check (`no-check`); otherwise run.
- The adapter's `run`: `selectPages`, then every check in `selection.run`. A site check gives one `CheckResult` with no `pages`. A page check gives one `CheckResult` whose `pages` holds each page's status, whose `status` is the worst page status by `RANK`, and whose `message` is the message of the first page with that status. `checkId` is the rule id, `link` is `null`, `scanner` is `rollcall`.
- A page whose response is not `text/html`, or whose `finalUrl` is on another origin, gives `skip` for every page check, with `not an HTML page (<content type>)` or `redirects to <origin>`. A page whose fetch rejects gives `error` with the reason.
- A check that throws gives `error` with the reason, and the other checks still run.
- When `selectPages` throws, the adapter rejects, and `run.ts` records the scanner as unavailable as it does for any adapter.
- `sendsUrlsTo` is `null`. `scope` is `'page-list'`, `scopeCount` is the number of pages, `headline` is `null`, `raw` is `{ pages, selection }`. `detail` returns `[]`.

- [ ] **Step 1: Write failing tests.**
  - `select.test.ts`: one small catalog with a rule for each branch above; `profiles: ['content', 'ecommerce']` takes the union with `base`; `'all'` takes everything; an exclusion of a rule outside the profiles lands in `unusedExclusions` and not in `excluded`.
  - `check.test.ts`: `visibleText` drops script and style text.
  - `rollcall.test.ts`, with two stub checks and a stub fetcher: the shapes above; the PDF page; the off-origin redirect; a throwing check; a rejecting page fetch; a sitemap that answers 500 makes `run` reject.
  - A guard in `test/rules/registry.test.ts`: every key of `CHECKS` is a catalog rule id, and each check's `judges` equals the rule's `judges`.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the four files. `CHECKS` is an empty map for now.
- [ ] **Step 4: Run `npx vitest run`.** Expected: pass.
- [ ] **Step 5: Commit** `feat: add the own scanner's engine`.

---

### Task 6: Base checks for the site's files and crawler access

**Files:**
- Create: `src/own/robots.ts`, `src/rules/robots-txt.ts`, `sitemap.ts`, `llms-txt.ts`, `llms-txt-structure.ts`, `ai-crawlers-allowed.ts`, `bot-http-access.ts`, `missing-pages-return-404.ts` (all under `src/rules/`)
- Modify: `src/rules/index.ts`
- Test: `test/own/robots.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Produces:

```ts
// src/own/robots.ts
export interface RobotsGroup { agents: string[]; allow: string[]; disallow: string[] }
export interface Robots { groups: RobotsGroup[]; sitemaps: string[] }
export function parseRobots(text: string): Robots;
export function isAllowed(robots: Robots, agent: string, path: string): boolean;   // RFC 9309: most specific group, longest match, allow wins a tie
export const AI_CRAWLERS: readonly string[];
```

`AI_CRAWLERS`: `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `ClaudeBot`, `Claude-User`, `Claude-SearchBot`, `PerplexityBot`, `Perplexity-User`, `Google-Extended`, `Amazonbot`, `Applebot-Extended`, `CCBot`, `Bytespider`, `meta-externalagent`.

| Rule | pass | warn | fail | skip |
| --- | --- | --- | --- | --- |
| `robots-txt` | `/robots.txt` answers 200, is not HTML, and has a `User-agent` line | | Any other answer | |
| `sitemap` | A sitemap named in `robots.txt`, or else `/sitemap.xml`, answers 200 with `<urlset` or `<sitemapindex` and one `<loc>` | | None does | |
| `llms-txt` | `/llms.txt` answers 200, is not HTML and is not empty | | Any other answer | |
| `llms-txt-structure` | The first line with text is the only `# ` heading, and a `## ` section holds a markdown link | One `# ` heading, but no `## ` section with a link | No `# ` heading, or more than one | No `llms.txt` |
| `ai-crawlers-allowed` | `isAllowed(robots, agent, '/')` for every entry of `AI_CRAWLERS`; also when there is no `robots.txt` | | Any is not allowed; the message names them | |
| `bot-http-access` | The site's home page answers below 400 when asked with `userAgent: 'GPTBot'` | | It answers 400 or above while the plain request did not; the message gives both statuses | The plain request also fails |
| `missing-pages-return-404` | `/rollcall-missing-page-check-7f3a9c` answers 404 or 410 | | Any other status | |

- [ ] **Step 1: Write failing tests.** `robots.test.ts` covers the Review Focus line: a byte order mark, CRLF, `user-agent:` in lower case, two `User-agent` lines over one group, comments, an empty `Disallow:` (allows everything), `Disallow: /` for `*` with `Allow: /` for `GPTBot`. Each rule's test has one case per filled cell of the table, with a stub fetcher, and asserts the status and that the message names the evidence.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the parser and the seven checks, and register them.
- [ ] **Step 4: Run `npx vitest run`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check the site files and crawler access natively`.

---

### Task 7: Base checks for HTTPS and the security headers

**Files:**
- Create: `src/rules/https.ts`, `hsts.ts`, `content-security-policy.ts`, `nosniff.ts`, `frame-protection.ts`, `referrer-policy.ts`
- Modify: `src/rules/index.ts`
- Test: one `test/rules/<rule-id>.test.ts` per check

All judge the site, from the plain response of `ctx.site`.

| Rule | pass | warn | fail | skip |
| --- | --- | --- | --- | --- |
| `https` | `site` is `https:` and its `http:` form redirects to `https:` | `site` is `https:` and the `http:` form does not redirect, or does not answer | `site` is `http:` | |
| `hsts` | `Strict-Transport-Security` with `max-age` of 31536000 or more | A lower `max-age` | No header, or no `max-age` | `site` is `http:` |
| `content-security-policy` | A `Content-Security-Policy` header | Only `Content-Security-Policy-Report-Only` | Neither | |
| `nosniff` | `X-Content-Type-Options: nosniff` (any case) | | Anything else | |
| `frame-protection` | `X-Frame-Options` of `DENY` or `SAMEORIGIN`, or a CSP with `frame-ancestors` | | Neither | |
| `referrer-policy` | A `Referrer-Policy` header whose last token is not `unsafe-url` | | No header, or `unsafe-url` | |

- [ ] **Step 1: Write failing tests,** one case per filled cell.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement and register the six checks.**
- [ ] **Step 4: Run `npx vitest run`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check HTTPS and the security headers natively`.

---

### Task 8: Base checks for the pages

**Files:**
- Modify: `package.json` (`node-html-parser`, exact version, in `devDependencies`), `src/rules/index.ts`
- Create: `src/rules/indexing-allowed.ts`, `server-rendered-content.ts`, `document-title.ts`, `heading-order.ts`, `semantic-landmarks.ts`, `page-language.ts`, `image-alt-text.ts`, `link-text.ts`
- Test: one `test/rules/<rule-id>.test.ts` per check

All judge a page.

| Rule | pass | warn | fail |
| --- | --- | --- | --- |
| `indexing-allowed` | No `noindex` in `<meta name="robots">` or in `X-Robots-Tag` | | Either has it; the message says which |
| `server-rendered-content` | `visibleText` of `<body>` has 200 characters or more | | Fewer; the message gives the count |
| `document-title` | One `<title>` with text | More than one | None, or empty |
| `heading-order` | One `<h1>`, and no heading more than one level below the heading before it | More than one `<h1>`, or a skipped level; the message names the first | No `<h1>` |
| `semantic-landmarks` | A `<main>` element or `role="main"` | | Neither |
| `page-language` | `<html lang>` with a value | | Missing or empty |
| `image-alt-text` | Every `<img>` has an `alt` attribute (an empty one counts) | | Any has none; the message gives the count and the first `src` |
| `link-text` | Every `<a href>` has text, an `aria-label`, a `title`, or an image with `alt` text | A link whose whole text is `click here`, `here`, `read more`, `more` or `link` (any case) | A link with none of them; the message gives the count and the first `href` |

- [ ] **Step 1: Write failing tests,** one case per filled cell, plus the Review Focus cases: unclosed tags, two `<title>` elements, a document with no `<html>` element. None throws.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: `npm install --save-dev --save-exact node-html-parser`,** then implement and register the eight checks. `Page.html` is parsed once, in the adapter.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** The third-party notices test may ask for `npm run build` to refresh the licence notices. Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check the page structure natively`.

---

### Task 9: Reports in own mode

**Files:**
- Modify: `src/types.ts`, `src/consolidate.ts`, `src/accept.ts`, `src/render/scorecard.ts`, `src/render/html.ts`, `src/render/badge.ts` (only if it reads scanner ids)
- Test: `test/consolidate.test.ts`, `test/accept.test.ts`, `test/render/scorecard.test.ts`, `test/render/html.test.ts`, `test/render/report-fixture.ts`

**Interfaces:**
- Produces, in `src/types.ts`:

```ts
// Report gains:
own?: {
  mixed: boolean;                       // another scanner ran in the same run
  profiles: Profile[] | 'all';
  leftOut: number;
  pages: number;
  excluded: Exclusion[];
  notChecked: Array<{ rule: string; why: NotCheckedReason }>;
  unusedExclusions: string[];
};
```

- `consolidate` takes an optional `own` with those fields and writes it to the report. In own mode (`own` set and not `mixed`), `rows` holds only the rules of `selection.run`; excluded, not-checked and left-out rules are in no row and no count. In a mixed run, every rule keeps its row, as today.
- `catalogDrift` and `unmappedChecks` never treat a `rollcall` result as unmapped or stale.
- `parsePin` accepts `rollcall` for any rule.

What the renderers add, in both the scorecard and the HTML page:
  - A scanner line for `rollcall`: `Rollcall's own checks`, the number of pages, and `local, no URL is sent to a scanning service`.
  - In a mixed run, a note at the top: `This run mixes Rollcall's own scanner with other scanners. The own scanner is meant to be run in their place, not beside them.`
  - `Profiles: content, ecommerce` (or `all`), and `N rules are outside these profiles and were not run` when `leftOut` is above 0.
  - A collapsed section "Excluded" (rule title, reason), and one "Not checked" grouped by reason: `needs the public site`, `needs a browser`, `needs a hosted service`, `not checked yet`.
  - A line for each of `unusedExclusions`: `'<rule>' is excluded, but the profiles already leave it out`.
  - Under each failing or warning rule in own mode, a "See also" line that names, from the catalog, each other scanner that maps a check to the rule, with its check ids.
  - In own mode, "Scanners disagree" and the scanner detail sections are absent, and the legend does not explain page counts of other scanners.

- [ ] **Step 1: Add an own-mode report to `test/render/report-fixture.ts`** (a second export, `ownReport`), built by `consolidate` from a stub `rollcall` run with one pass, one fail with two pages, one warn, one excluded rule and one rule of each not-checked reason. Add a mixed variant.
- [ ] **Step 2: Write failing tests:** `consolidate` (rows, tally, `own` block, both modes); `accept` (a `rollcall` pin matches and breaks as other pins do); renderers (each bullet above as an assertion on the output, plus one snapshot of each renderer for `ownReport`).
- [ ] **Step 3: Run them.** Expected: fail.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run `npx vitest run`.** Expected: pass, and the existing aggregate snapshots are unchanged. Read the two new snapshots as a person would before committing them.
- [ ] **Step 6: `npm run build`, then commit** `feat: report an own scanner run`.

---

### Task 10: Wire the run, the CLI and the Action

**Files:**
- Modify: `src/run.ts`, `src/cli.ts`, `src/main.ts`, `action.yml`, `scripts/action-yml.test.mts`, `.github/workflows/test-package.yml` (only the fixture-site job)
- Test: `test/run.test.ts`, `test/cli.test.ts`, `test/main.test.ts`

**Interfaces:**
- Consumes: everything above.
- `liveEnv` adds `rollcall: rollcallAdapter(CHECKS, loadCatalog(), version)` to `adapters`.
- The adapter calls `selectRules(catalog, input.own, (id) => checks.has(id))` and returns the result in `raw.selection`. `run` reads it from the `rollcall` run and passes it to `consolidate` as `own`, with `mixed` and `pages`. When the `rollcall` run is unavailable, `own` is built from `selectRules` alone, with `pages: 0`. The deadline for `rollcall` is 30 minutes.
- Run log, before any request: `rollcall: checking <site> from this machine; no URL is sent to a scanning service`. In a mixed run, also the note of Task 9.
- New Action inputs and CLI flags: `config` (`--config <path>`) and `profile` (`--profile <a,b>`), both default empty. `urls` becomes `required: false` in `action.yml`; `parseInputs` still demands it in every case Task 2 does.
- New Action outputs: `excluded` and `not-checked`, the two counts, empty outside own mode.
- `action.yml` `description`: `One report on agent readiness, from three scanners or from Rollcall's own checks.`

- [ ] **Step 1: Write failing tests.**
  - `run.test.ts`: an own-mode run over a stub fetcher that serves `test/fixtures/site/` writes the five files, and `report.own` is set; a sitemap that answers 500 gives a `rollcall` scanner entry with `available: false` and exit code 0; `fail-on: fail` with a failing base rule gives exit code 1; a mixed run logs the note.
  - `cli.test.ts`: `scan --scanners rollcall --config x.yml` with no URL runs; `--profile shop` exits 2; the usage text lists the two flags and `rollcall`.
  - `main.test.ts`: the two inputs are read and the two outputs are set.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement,** and update `scripts/action-yml.test.mts` for the new inputs, outputs and the optional `urls`.
- [ ] **Step 4: In the fixture-site job of `test-package.yml`,** add a step that runs the action with `scanners: rollcall` and `urls: http://localhost:8787/`, and a step that fails unless `report.json` has `own.pages` of 1 or more. No `uses:` line is added, so `actions.lock` does not change; confirm with `npm run actions:lock:verify` and `npm run lint:workflows`.
- [ ] **Step 5: Run `npm run typecheck && npm run test:coverage && npm run test:scripts && npm run build`.** Expected: pass at 100%, `dist/` rebuilt.
- [ ] **Step 6: Run it for real:** `node scripts/serve-fixture-site.mts &` then `node dist/cli.js scan http://localhost:8787/ --scanners rollcall --output-dir /tmp/own`, and read `/tmp/own/scorecard.md`. Stop the server by its process id.
- [ ] **Step 7: Commit** `feat: run the own scanner from the CLI and the Action`.

---

### Task 11: Decisions and documentation

**Files:**
- Create: `docs/adrs/0011-rollcall-has-an-own-scanner.md`, `docs/adrs/0012-profiles-select-rules-and-exclusions-remove-them.md`, `scripts/unchecked-rules.test.mts`, `scripts/unchecked-rules.txt`
- Modify: `docs/adrs/0001-aggregate-three-scanners-run-no-checks.md` (Status `Superseded`, link to 0011), `docs/adrs/README.md`, `README.md`, `CLAUDE.md`, `site/` (the page and `site/test/facts.test.ts` where they quote the README or `action.yml`)

- [ ] **Step 1: Write the guard `scripts/unchecked-rules.test.mts`.** It reads `catalog/rules.json` and the file names in `src/rules/`, lists the rules with `reach` `local` or `public` that have no check, and fails unless that list equals `scripts/unchecked-rules.txt` (one id per line, sorted). Its failure message tells the reader to update the file. Run `npm run test:scripts`: it fails, then write the file and it passes.
- [ ] **Step 2: Write the two ADRs** from `docs/adrs/0000-adr-template.md`, with the options and reasons of the spec's "Approaches" and "Profiles and exclusions" sections. References link issue #44 and the spec, never this plan. Update the index.
- [ ] **Step 3: Update `README.md`.** Own mode is called a preview. Add: what own mode is and that it replaces the three in a run; the `config` file with every key, its default and the page limit; `profile`; patterns; exclusions beside the accept file (a table of the difference); where a check runs and what "Not checked" means; the request limits and deadlines of Task 4 and Task 10; the mixed-run note; the new inputs, flags and outputs in the existing tables; exit codes. Name `catalog/rules.json` as the list of rules, with no counts.
- [ ] **Step 4: Update `CLAUDE.md`:** the product rule "Every verdict comes from a scanner: no native checks" becomes two rules (aggregate mode never judges; own mode judges only through a check in `src/rules/` named by its rule id), and the overview, the structure table and the build notes mention `src/own/` and `src/rules/`.
- [ ] **Step 5: Update the site** so its page and `site/test/facts.test.ts` agree with the README and `action.yml`. From `site/`: `npm run typecheck && npm test`.
- [ ] **Step 6: Run everything:** `npm run typecheck && npm run test:coverage && npm run typecheck:scripts && npm run test:scripts && npm run lint:workflows && npm run build && git status --short`. Expected: all pass, and nothing uncommitted under `dist/`.
- [ ] **Step 7: Commit** `docs: describe the own scanner preview and record its decisions`.
