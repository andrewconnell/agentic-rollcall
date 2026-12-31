# Content profile checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every rule of the `content` profile a check in the own scanner, so that a run with `--profile content` has no rule under "not checked yet".

**Architecture:** One module per rule in `src/rules/`, under the rule's id, as step 1 set up. What several checks read is parsed by shared helpers in `src/own/`: `robots.txt` lines, markdown, JSON-LD, the kind of a page, and login and challenge pages. The engine gains two small things: a page check may judge a response that is not a readable page, and the fetcher can repeat a request on purpose.

**Tech Stack:** TypeScript (erasable syntax, `strict`), Node 24, Vitest with the 100% coverage gate, `node-html-parser`, esbuild bundles in `dist/`. No new dependency.

**Spec:** [`docs/specs/issue-044-20261230-own-scanner-design.md`](../../specs/issue-044-20261230-own-scanner-design.md). This plan is the `content` part of step 2 of its "Steps" ([#46](https://github.com/andrewconnell/agentic-rollcall/issues/46), epic [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)).

## Global Constraints

- Never open or copy from `github.com/isagentready/isagentready`. A check follows the standards in its rule's `references` and the rule's own `description`. `node_modules/afdocs/` is MIT and may be read, but code, messages and descriptions here are our own words, with no run of four or more words shared with a scanner's text.
- The rule's `description` in `catalog/rules.json` is what a site owner is held to. Each task edits the descriptions it lists under "Catalog text". Code, table and description must agree.
- A false `fail` is worse than a false `pass`. When a page or a file could be fine and the check cannot tell, the verdict is `warn`, `pass` or `skip`, as the tables say.
- A rejected request, status 429, status 500 or above, or a file over 5 MB gives `error`, by throwing. The only exceptions are written in the tables: `no-bot-interference` (429, challenges and repeated timeouts are what it judges) and `html-download-size` (a page over 5 MB is known to be large).
- Requests go only through `ctx.fetcher`. Its limits stay: 4 at once, 100 ms between requests to one host, 20 seconds, 5 MB, 10 redirects.
- Every walk over a page or a JSON value is iterative and linear in the size of the page. No check climbs `parentNode` for each element: the page `'<div>'.repeat(100_000)` in `test/rules/page-checks.test.ts` must stay fast. No regular expression may backtrack over a hostile body.
- `any` only with a `// reason:` comment. Parsed JSON is `unknown` and is narrowed with `isObject` from `src/adapters/shared.ts`.
- Relative imports name the `.ts` file. `npm run test:coverage` stays at 100%.
- Register each check in `CHECKS` in `src/rules/index.ts`, and remove its id from `scripts/unchecked-rules.txt`. Add each check that judges pages to the list in `test/rules/page-checks.test.ts`, in the order of `CHECKS`.
- The default of `scanners` and `schemaVersion: 1` do not change. Snapshots in `test/render/__snapshots__/` may change only where they print a description that a task edits. After `npx vitest run -u`, read that diff.
- `README.md` lists no thresholds or counts of rules. Thresholds are in the descriptions.
- After any change under `src/` or `catalog/`: `npm run build`, and commit `dist/` with it.
- Commit messages are Conventional Commits with the footer `related #46`. Ordered lists in markdown use `1.` for every item.
- Work is committed on `claude/issue-046-content-checks`.
- Out of scope: checks of rules that are only in other profiles, new rules, fix prompts, add-ons, DNS, MCP requests, and the change to the catalog canary that the spec's "Steps" ties to the first profile (nothing in this plan depends on it).

## Review Focus

- **JSON-LD as real sites write it:** `@graph`, an array at the root, `@type` as a list, `https://schema.org/Article` as the type, one entity split over two blocks by `@id`, and a string that holds `<a href=/x/>`, which `parseHtml` changes before the check sees it. None may be reported as broken. (Tasks 1 and 7)
- **WordPress marks static pages as articles.** SEO plugins write `og:type` `article` on an About page, and themes wrap every page in `<article>`. Neither alone may make a page editorial, or `author-attribution` fails pages that have no author. (Task 7)
- **A sign-in page that is meant to be one,** in a sitemap or in a list, and a page with a sign-in form in its header. Neither fails `no-login-wall`. (Task 5)
- **A site that answers 200 with its HTML shell for every address.** No well-known file, markdown address or trust page may be found there. (Tasks 3, 4 and 8)
- **`Content-Signal` and `Content-Usage` lines between `User-agent` and `Allow` lines,** in any letter case, with a path in front, or before the first group. (Task 2)

---

## File structure

| File | Responsibility |
| --- | --- |
| `src/own/fetcher.ts` | Gains `bytes` on a response and `again` on a variant |
| `src/own/check.ts` | Gains `judgeUnread`, `homePage`, `lengthOf`, `scriptText` |
| `src/adapters/rollcall.ts` | Asks a page check's `judgeUnread` about a response that is no readable page |
| `src/own/robots.ts` | Gains `robotsLines`, the crawler lists and usage preferences |
| `src/own/markdown.ts` | Markdown lines and links, telling markdown from HTML, markdown addresses |
| `src/own/access.ts` | Login walls and challenge pages |
| `src/own/json-ld.ts` | JSON-LD and microdata |
| `src/own/page-kind.ts` | Whether a page is an article or a product page |
| `src/rules/<rule-id>.ts` | One check per rule |
| `catalog/rules.json` | Thresholds and scope of the checks in the descriptions |
| `test/own/*`, `test/rules/*` | Tests, mirroring `src/` |

---

### Task 1: Engine additions

**Files:**
- Modify: `src/own/fetcher.ts`, `src/own/check.ts`, `src/adapters/rollcall.ts`, `src/rules/server-rendered-content.ts` (uses `lengthOf`), `test/rules/context.ts`
- Test: `test/own/fetcher.test.ts`, `test/own/check.test.ts`, `test/adapters/rollcall.test.ts`

**Interfaces:**
- Produces:

```ts
// src/own/fetcher.ts
export interface FetchVariant { accept?: string; userAgent?: string; again?: number }
// Fetched gains `bytes: number`: the size of the body as received after decompression. When
// `truncated`, the bytes received before the download stopped, so more than 5 MB.

// src/own/check.ts: the page variant of Check gains an optional member
judgeUnread?(response: Fetched, ctx: SiteContext): Promise<Finding | null>;

export async function homePage(ctx: SiteContext): Promise<{ url: string; response: Fetched; root: HTMLElement }>;
export const lengthOf: (text: string) => number;               // code points of oneLine(text)
export function scriptText(script: HTMLElement): string;       // the source of a script, as served

// test/rules/context.ts
export function judgePage(
  id: string, html: string, headers?: Record<string, string>,
  over?: { files?: Record<string, Canned>; response?: Partial<Fetched>; pages?: string[]; url?: string },
): Promise<Finding>;
export function judgeUnread(
  id: string, response: Partial<Fetched>, files?: Record<string, Canned>,
): Promise<Finding | null>;
// Canned's function form also gets the request's headers: (agent: string, headers: Headers) => Answer | Error
// judge() gains a last parameter `pages: string[] = [SITE]`
```

- `again` is part of the key that keeps a response and changes nothing in the request. `get(url, { again: 1 })` therefore sends a second request for a URL that was fetched before.
- The adapter calls `judgeUnread` when a page was answered but is not judged: it redirects to another origin, answers with a status of 400 or above except 429 and 5xx, is not HTML, or is over 5 MB. `null`, or a check without the member, keeps today's `skip` or `error`. A `judgeUnread` that throws gives `error`. A page whose request was rejected never reaches it.
- What the run says when no page could be judged (`unjudged`) does not change: it follows the reading of the page, not the verdict of a check.
- `homePage` throws when the response needs `requireAnswer`, answers 400 or above (`the home page answered <status>`), is truncated, or is not HTML by `isHtml` (`the home page is not HTML`). It parses `ctx.site`'s plain response.
- `scriptText` takes the `rawText` of the element and turns `parseHtml`'s inserted form feed back (`SET_APART` to `/>`), so JSON in a script is what the site served.

- [ ] **Step 1: Write failing tests.**
  - `fetcher.test.ts`: `bytes` counts bytes and not characters (`é` is 2); for a body over 5 MB it is above 5 MB and `truncated` is `true`; `again: 1` and `again: 2` make one request each beside the plain one; the same `again` twice makes one.
  - `check.test.ts`: `homePage` for each of its throws and for a good page; `lengthOf('  a \n b ')` is 3; `scriptText` of `<script type="application/ld+json">{"a":"<a href=/x/>"}</script>` after `parseHtml` parses as JSON and gives the same string.
  - `rollcall.test.ts`: a page check with `judgeUnread` judges a 401 page, an off-origin redirect, a PDF and a page over 5 MB; `null` gives the old finding; a throw gives `error`; 429, 503 and a rejected request do not call it; other checks of the same page keep the old finding.
- [ ] **Step 2: Run `npx vitest run test/own test/adapters`.** Expected: the new tests fail.
- [ ] **Step 3: Implement,** and extend `test/rules/context.ts`. Existing tests that build a `Fetched` by hand gain `bytes`.
- [ ] **Step 4: Run `npm run typecheck && npx vitest run`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: let a page check judge a response that is no page`.

---

### Task 2: Policies in robots.txt

**Files:**
- Create: `src/rules/ai-crawler-rules.ts`, `training-crawler-policy.ts`, `shared-training-token.ts`, `content-signals.ts`, `content-usage.ts` (all under `src/rules/`)
- Modify: `src/own/robots.ts`, `src/rules/ai-crawlers-allowed.ts` (imports `TRAINING_CRAWLERS`), `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: `test/own/robots.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `readFile`, `notTextFile`, `homeHeaders` (`src/own/check.ts`).
- Produces, in `src/own/robots.ts`:

```ts
export interface RobotsLine { key: string; value: string; agents: string[] }
export function robotsLines(text: string): RobotsLine[];
export const TRAINING_CRAWLERS: readonly string[];
export const OTHER_AI_AGENTS: readonly string[];
export const TRAINING_TOKEN = '__usage_ai-training';
export type Preference = { use: string; allowed: boolean };
export function signalsOf(value: string): Preference[];    // a Content-Signal value
export function usageOf(value: string): Preference[];      // a Content-Usage value
export async function readRobots(ctx: SiteContext): Promise<{ url: string; lines: RobotsLine[]; robots: Robots; why: string | null }>;
```

- `robotsLines` gives every `key: value` line in order, without comments, with the key in lower case and the value trimmed. `agents` holds the lower-case product tokens of the line's group, and is empty before the first group. A line with an empty value is kept, since `Disallow:` is a rule that allows everything.
- `parseRobots` is rewritten on top of `robotsLines`, and its results for the existing tests do not change. One reading changes: a `Content-Signal` or `Content-Usage` line now ends the list of `User-agent` lines above it, as `Allow` and `Disallow` do, because the IETF draft makes it a rule of the group.
- `TRAINING_CRAWLERS` is the set `TRAINING` of `ai-crawlers-allowed.ts`, moved without a change. `OTHER_AI_AGENTS` is `anthropic-ai`, `claude-web`, `cohere-ai`, `cohere-training-data-crawler`, `FacebookBot`, `Diffbot`, `omgili`, `omgilibot`, `Timpibot`, `Ai2Bot`, `DuckAssistBot`, `MistralAI-User`, `Amzn-SearchBot`, `Amzn-User`, `meta-externalfetcher`. Of these, the ones that collect for training are those before `DuckAssistBot`; the module holds the two parts as two constants and exports their union.
- `signalsOf`: drops a leading path (a first token that starts with `/`), splits on `,`, and keeps each `name=yes` or `name=no` whose name is `search`, `ai-input` or `ai-train`. Names and values in any letter case. Other names, such as `use=reference`, are ignored.
- `usageOf`: drops a leading path, splits on `,`, drops what follows `;`, and keeps each `label=y` or `label=n` whose label is `train-ai`, `ai-use` or `search`, in lower case only, as the vocabulary draft is case sensitive. The last value of a label wins, also when that value is not `y` or `n`, which removes the label.
- `readRobots` returns `why` from `notTextFile`, with empty `lines` when it is not null.

All judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `ai-crawler-rules` | Rules for AI crawlers by name | An `Allow` or `Disallow` line in a group that names one of `AI_CRAWLERS` or `OTHER_AI_AGENTS`; the message names up to 5 of them | A group names one, but no such group has an `Allow` or `Disallow` line | None is named, or there is no `robots.txt` | |
| `training-crawler-policy` | It can be told which training crawlers are blocked | One of these has an `Allow` or `Disallow` line: a group that names a training crawler, or a group for `TRAINING_TOKEN`. Or the `*` group does not allow `/`. The message lists the training crawlers that may not fetch `/`, or says that none is blocked | Only a `Content-Signal` with `ai-train`, or a `Content-Usage` with `train-ai`, speaks about training | None of these, or no `robots.txt` | |
| `shared-training-token` | A group for the shared token | An `Allow` or `Disallow` line in a group that names `TRAINING_TOKEN`; the message says whether `/` is allowed | The token is named, but its group has no such line | It is not named, or there is no `robots.txt` | |
| `content-signals` | A usage statement in `robots.txt` | A `Content-Signal` line with a preference by `signalsOf`, or a `Content-Usage` line with one by `usageOf` | Such a line exists, but none gives a preference | No such line, or no `robots.txt` | |
| `content-usage` | The IETF preference | A `Content-Usage` line with a preference by `usageOf`, or the same in the `Content-Usage` header of the home page | A line or a header exists, but gives no preference | Neither exists | |

- All product tokens are compared without letter case, by the token that `isAllowed` reads (`GPTBot/1.0` names `gptbot`). `isAllowed(robots, agent, '/')` decides "blocked". For `TRAINING_TOKEN` only its own groups count, never `*`, as the draft says.
- `content-usage` asks for the home page only when `robots.txt` gives no preference. When `robots.txt` was read without one and the home page cannot be read, it throws, since the header may be there.
- `robots.txt` missing is a `fail` for each of these: the rules state what the file says, and `exclude` is how an owner opts out.
- **Sources.** `contentsignals.org` builds its text with a script and could not be read as a file. The names and values come from Cloudflare's managed `robots.txt` documentation. The shared token has no reference in the catalog today. It is `__usage_ai-training` of `draft-kelley-aipref-training-preference-signal`. Add `https://datatracker.ietf.org/doc/draft-kelley-aipref-training-preference-signal/` to the rule's `references`.

Catalog text (append to the description, except where it says replace):
  - `ai-crawler-rules`: `A group counts when it names a known AI crawler and has an Allow or Disallow line.`
  - `training-crawler-policy`: `Rollcall's own check accepts a group for a training crawler, a group for the shared training token, or a rule that shuts every crawler out, and warns when only a usage preference speaks about training.`
  - `shared-training-token`, replace: `One robots.txt group for __usage_ai-training, the token that AI training crawlers share, sets a single rule for every crawler that honors it.`
  - `content-usage`: `The Content-Usage header of the home page counts as well.`

- [ ] **Step 1: Write failing tests.** `robots.test.ts`: `robotsLines` on two agents over one group, a line before the first group, an empty `Disallow:`, a comment after a value; a `Content-Signal` line between two `User-agent` lines makes two groups; `signalsOf` on `search=yes, ai-train=no, use=reference`, `/blog/ AI-Train=NO` and `ai-train=maybe`; `usageOf` on `train-ai=n`, `/ai-ok/ train-ai=y`, `train-ai;x=1, train-ai=y`, `Train-AI=n` (nothing) and `train-ai=y, train-ai` (nothing). Each rule: one case per filled cell, one for HTML served at `/robots.txt`, and one that 503 rejects. `training-crawler-policy`: `User-agent: *` with `Disallow: /`, and with `Allow: /` only.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helpers and the five checks, register them, edit the catalog text and `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check the crawler policies in robots.txt natively`.

---

### Task 3: Well-known files and endpoints

**Files:**
- Create: `src/rules/tdmrep.ts`, `ai-txt.ts`, `web-bot-auth.ts`, `agent-search.ts`, `nlweb-ask.ts`
- Modify: `src/own/check.ts` (`readJson`), `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: `test/own/check.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `readFile`, `notTextFile`, `homePage`, `isHtml` (`src/own/check.ts`); `robotsLines` (Task 2).
- Produces, in `src/own/check.ts`:

```ts
export function readJson(response: Fetched): { value: unknown } | null;   // null when the body is not JSON; a byte order mark is allowed
export const typeOf: (response: Fetched) => string;                       // the media type, lower case, without parameters; '' for none
```

All judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `tdmrep` | A TDM reservation declaration | `/.well-known/tdmrep.json` is a JSON array with 1 or more entries, each an object with a string `location` and a `tdm-reservation` of `0` or `1`. Or the home page declares `tdm-reservation` `0` or `1` in a response header or a `<meta name>` | The file is JSON, but is empty, is not an array, or has an entry that is not such an object; the message names the first | The file does not answer 200, is HTML or is not JSON, and the home page declares nothing | |
| `ai-txt` | A policy in `ai.txt` | `/ai.txt`, or else `/.well-known/ai.txt`, is a text file by `notTextFile` with a `key: value` line by `robotsLines` | It is a text file with text, but has no such line | Neither is a text file with text | |
| `web-bot-auth` | Keys for the site's bots | `/.well-known/http-message-signatures-directory` is a JSON object whose `keys` array has an object with a string `kty`, served as `application/http-message-signatures-directory+json` | The same with another media type. Or it answers 200 with something that is neither HTML nor an object with a `keys` array | It is an object with a `keys` array in which no entry has a string `kty` | It does not answer 200, or is HTML: `no key directory, which only a site that sends bots needs` |
| `agent-search` | A search endpoint | `/.well-known/search?q=<word>` answers 200, is not HTML, and its body holds an `http(s)` URL or a markdown link | It answers 200, is not HTML and names no page. Or it answers 400, 401, 403 or 405, so something is there | It answers 200 with HTML, or any other status | |
| `nlweb-ask` | The NLWeb question endpoint | `/ask?query=<question>&streaming=false&mode=list` answers 200 with a JSON object that has a `results` array or a `query_id`. Or it answers `text/event-stream` with a `data:` line | It answers 400, 401, 403 or 405 and is not HTML. Or it answers 200 with other JSON | It answers 200 with anything else, HTML with any status below 500 except 429, or any other status | |

- `tdmrep` asks for the home page only when the file does not pass. A home page that cannot be read then rethrows. A `tdm-reservation` in the file is a number. The strings `"0"` and `"1"` give `warn`, since the standard writes numbers. In a header or a `<meta>` they are strings.
- `ai-txt` makes the second request only when the first file is no text file with text. When either answer needs `requireAnswer` and the other does not pass, it throws.
- `web-bot-auth` never fails a site for having no directory: whether the site sends bots cannot be seen from outside.
- The search word of `agent-search` is the longest word of 4 or more letters in the home page's `<title>`, the first of equal length, in lower case. When the title has none, it is `about`. One request, plus the shared one for the home page. A 503, which Cloudflare gives until its index is ready, is `error` through `requireAnswer`.
- The question of `nlweb-ask` is `What is this site about?`, with `Accept: application/json`. One request, since an answer can cost the site money. The check does not ask for the MCP tool: a request to an MCP server needs POST and a session, which the rules of job `mcp-server` will bring. The new catalog text says so.
- The `nlweb.ai/spec` page did not load (its certificate does not match). The parameters and the answer come from the NLWeb REST API document in the repository that the rule references.

Catalog text:
  - `tdmrep`: `The tdm-reservation header or meta element of the home page counts as well.`
  - `ai-txt`: `Rollcall's own check looks at /ai.txt and then at /.well-known/ai.txt.`
  - `web-bot-auth`: `A site without a key directory is not judged, because nobody can see from outside whether it sends bots.`
  - `nlweb-ask`: `Rollcall's own check asks /ask one question and does not look for the MCP tool.`

- [ ] **Step 1: Write failing tests:** one case per filled cell, a site that serves `<!doctype html>` with status 200 for every address (all five: `fail`, and `skip` for `web-bot-auth`), and a 503 that rejects. `agent-search`: the word is chosen from the title, and is percent-encoded. `tdmrep`: the header and the `<meta>` each pass.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement and register the five checks,** with the catalog text and `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check the well-known policy files and endpoints natively`.

---

### Task 4: llms.txt and markdown

**Files:**
- Create: `src/own/markdown.ts`, `src/rules/llms-txt-links-resolve.ts`, `llms-txt-size.ts`, `markdown-negotiation.ts`, `markdown-urls.ts`
- Modify: `src/rules/llms-txt-structure.ts` (imports `proseLines`), `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: `test/own/markdown.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `readLlmsTxt` (`src/rules/llms-txt.ts`), `typeOf` (Task 3), `lengthOf` (Task 1).
- Produces, in `src/own/markdown.ts`:

```ts
export function proseLines(text: string): string[];          // `prose` of llms-txt-structure.ts, moved
export function markdownLinks(text: string): string[];       // the addresses of `[text](address)`, in order, without repeats
export type MarkdownKind = 'typed' | 'untyped' | null;
export function markdownKind(response: Fetched): MarkdownKind;
export function markdownUrls(pageUrl: string): string[];
export async function negotiated(ctx: SiteContext, pageUrl: string): Promise<{ response: Fetched; kind: MarkdownKind }>;
export async function markdownAt(ctx: SiteContext, pageUrl: string): Promise<{ url: string; response: Fetched } | null>;
```

- `markdownLinks` reads `proseLines`, takes the address up to the first white space or the closing `)`, allows one level of balanced parentheses in it, strips `<` and `>` around it, and leaves out images (`![`).
- `markdownKind`: `null` unless the status is 200, the body has text and `isHtml` is false. `typed` for `text/markdown` or `text/x-markdown`. `untyped` for `text/plain`, `text/html`, `application/octet-stream` or no type, when one of the first 100 prose lines starts with 1 to 6 `#` and a space, or holds a markdown link. Otherwise `null`.
- `markdownUrls` drops the query and the fragment. For a path that ends in `/`: `<path>index.md`, `<path without the slash>.md` (not for `/`), `<path>index.html.md`. For a path that ends in `.html` or `.htm`: the path with `.md` in place of the extension, then the path with `.md` added. For any other path: `<path>.md`, `<path>/index.md`.
- `negotiated` asks for `pageUrl` with `accept: 'text/markdown'` and calls `requireAnswer`.
- `markdownAt` asks for each address of `markdownUrls` in turn and stops at the first whose `markdownKind` is not null. An answer that needs `requireAnswer`, or a rejection, is kept, and is thrown when no later address has markdown. It returns `null` when each address was answered and none has markdown. A redirect that ends at the page itself has HTML and so does not count.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `llms-txt-links-resolve` | site | Links in `llms.txt` lead somewhere | No tested link is broken | Broken links on the site's origin are fewer than 10% of those judged there, or only links to other origins are broken | 10% or more of the judged links on the site's origin are broken; the message gives both numbers and up to 5 addresses | No `llms.txt`, or no `http(s)` link in it |
| `llms-txt-size` | site | One read is enough | 50,000 characters or fewer | Up to 100,000 | More than 100,000 | No `llms.txt` |
| `markdown-negotiation` | page | Markdown on request | `negotiated` gives `typed` | It gives `untyped`; the message names the media type | It gives `null` | |
| `markdown-urls` | page | A markdown address | `markdownAt` finds one; the message names it | None, but a `<link rel="alternate" type="text/markdown">` of the page leads to markdown at an address that cannot be derived | Neither | |

- **Links:** addresses are resolved against the final URL of `llms.txt`, without their fragment, and only `http(s)` ones count. Broken means status 404 or 410. Any other status below 500, also 401 and 403, is a page that exists. 429, 5xx and a rejected request are not judged and are in no number. When no link on the site's origin and none elsewhere was judged, the check throws the first reason. When some were not judged and none is broken, it passes and the message says how many could not be read.
- **How many links:** at most 50 on the site's origin and 20 on other origins. When there are more, take them evenly spread over the file: index `floor(i * total / limit)`. The message says how many of how many were tested. The choice is the same on every run.
- Links to other origins get a plain GET through the fetcher. A false alarm from a stranger's bot protection is not possible, because only 404 and 410 count.
- `llms-txt-size` counts code points of the body as served. A file over 5 MB is `error`, through `readFile`.
- `markdown-negotiation` and `markdown-urls` use `page.response.finalUrl`. The announced `<link>` is asked for last, only on the site's origin, and only when `markdownAt` returns `null`.
- `untyped` passes `markdown-urls`: the rule asks for an address, and the media type is the business of `markdown-negotiation`.

Catalog text:
  - `llms-txt-links-resolve`: `Rollcall's own check tests up to 50 links on the site and 20 to other sites. It fails when 10% or more of those on the site answer 404 or 410, and warns when fewer do or when a link to another site does.`
  - `llms-txt-size`: `Up to 50,000 characters pass, and more than 100,000 fail.`
  - `markdown-urls`: `Rollcall's own check tries the page address with .md added or in place of its extension, and an index.md or index.html.md file under it. It warns when the page only links to its markdown version at another address.`

- [ ] **Step 1: Write failing tests.** `markdown.test.ts`: links in fenced code are left out; `[a](/x_(y))`, `[a](<b c>)`, `[a](/x "title")`; a line of 100,000 `[` is read quickly; `markdownKind` for each kind and for JSON; `markdownUrls` for `/`, `/a/`, `/a`, `/a.html?x=1#y`. Each rule: one case per filled cell. Links: exactly 10% broken fails and 1 of 11 warns; 51 links on the site test 50; all rejected throws; a relative link; one 503 beside good links passes and is named. A site that answers 200 with HTML for every address fails both markdown rules.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helper and the four checks, register them, edit the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass, and the tests of `llms-txt-structure` are unchanged.
- [ ] **Step 5: `npm run build`, then commit** `feat: check llms.txt links and the markdown versions natively`.

---

### Task 5: Access and responses

**Files:**
- Create: `src/own/access.ts`, `src/rules/no-login-wall.ts`, `login-wall-alternative.ts`, `no-bot-interference.ts`, `redirects-are-simple.ts`, `cache-headers.ts`
- Modify: `src/own/check.ts` and `src/rules/server-rendered-content.ts` (`runs` moves), `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: `test/own/access.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `judgeUnread`, `lengthOf`, `scriptText`, `again` (Task 1); `markdownAt`, `negotiated` (Task 4); `readLlmsTxt`.
- Produces, in `src/own/access.ts`:

```ts
export type Gate = { kind: 'gated' | 'maybe' | 'sign-in-page'; why: string };
export function gateOf(asked: string, response: Fetched, root: HTMLElement | null): Gate | null;   // null: open
export function challengeOf(response: Fetched): string | null;                                     // names the sign that was found
export const sameHostname: (a: string, b: string) => boolean;                                      // without letter case and a leading `www.`
```

- **Sign-in address:** a URL with a path segment, without its extension and in lower case, that is one of `login`, `log-in`, `signin`, `sign-in`, `sign_in`, `sso`, `wp-login`, `register`, `signup`, `sign-up`, `forgot-password`, `reset-password`.
- **Sign-in host:** the hostname is, or ends in a dot and, one of `okta.com`, `oktapreview.com`, `auth0.com`, `onelogin.com`, `pingone.com`, `login.microsoftonline.com`, `b2clogin.com`, `accounts.google.com`, `login.salesforce.com`. Or its first label is `login`, `signin`, `sso`, `idp` or `auth`.
- **`gateOf`, first match wins:**
  1. The asked URL is a sign-in address or on a sign-in host: `sign-in-page`.
  1. Status 401: `gated`.
  1. Status 403: `maybe`, because bot protection answers the same.
  1. It was redirected, and the final URL is on a sign-in host other than the asked one: `gated`.
  1. It was redirected, and the final page has a password field (`<input type="password">` outside `template` and `noscript`): `gated` when the final URL is a sign-in address or the text outside `<form>` elements has fewer than 200 characters.
  1. It was redirected to a sign-in address without such a field, whose form a script may add: `maybe`.
  1. It was not redirected, has a password field, and has fewer than 200 characters outside `<form>` elements: `maybe`, because it may be the site's own sign-in page under a name this list does not know.
  1. Otherwise `null`.
- **`challengeOf`:** a header `cf-mitigated: challenge`, `x-vercel-mitigated: challenge`, or `x-amzn-waf-action` with `challenge` or `captcha`, at any status. A `<title>` of `Just a moment...`, at any status. At a status of 400 or above, a body that holds `captcha-delivery.com`, `px-captcha` or `_Incapsula_Resource`. The script path `/cdn-cgi/challenge-platform/` is no sign: Cloudflare adds it to normal pages.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `no-login-wall` | page | The page is readable without an account | `gateOf` gives `null` | It gives `maybe` | It gives `gated`; the message says why | It gives `sign-in-page` |
| `login-wall-alternative` | site | Another route to gated pages | Every tested gated page has markdown | Some tested page has, or none has but `llms.txt` can be read | No tested page has, and there is no `llms.txt` | No page is `gated` |
| `no-bot-interference` | site | Ten requests in a row are answered | No request is interfered with | 1 or 2 are challenged or refused, or the only interference is status 429, or 2 or more requests get no answer | 3 are challenged or refused | No page can be read at first, and no challenge is seen |
| `redirects-are-simple` | page | The server redirects, and on the same hostname | No redirect, or each hop keeps the hostname by `sameHostname` | A hop to another hostname. Or a script or a `<meta http-equiv="refresh">` may send the reader on | The page only sends the reader on, by script or by `<meta>` | |
| `cache-headers` | page | A change arrives soon | See below | See below | See below | |

- **`no-login-wall`** uses `judgeUnread` for 401, 403 and off-origin redirects, where it returns the verdict of a non-null `gateOf` and otherwise `null`. For the off-origin case it parses the final body when `isHtml`.
- **`login-wall-alternative`** reads the plain response of every page of the run, one after another. The page checks share those responses. It parses a body only when it holds `password` in any letter case and the page was redirected. A page that rejects, or answers 429 or 5xx, is left out. When every page is left out, the check throws the first reason. It tests the first 10 gated pages with `markdownAt` and then `negotiated`. `llms.txt` is read only when no tested page has markdown.
- **`no-bot-interference` makes at most 10 requests of its own,** one after another, each a plain GET with `again` 1 to 10, over the first 10 pages of the run in turn, starting again at the first when there are fewer. It stops after the third interference. Before that it reads the plain responses of those pages, which the page checks share, and keeps the pages that answered below 400.
  - An interference is `challengeOf`, status 403, or status 429 on a page that answered before. Three of which any is not a 429 give `fail`; 429 alone never does, because the client can see it and wait.
  - A plain response that `challengeOf` names counts as an interference, and its page stays in the list.
  - A rejected request or another 5xx counts as "no answer". One alone, with no interference, is thrown. Two stop the check with `warn`.
  - The message gives the number of requests made and what was seen.
- **`redirects-are-simple`:**
  - Script: an inline script that runs (no `src`, `RUNS` of `server-rendered-content.ts`, which moves to `src/own/check.ts` as `export const runs`). It sends on for certain when its source, after white space and `"use strict";`, starts with an assignment to `location`, `location.href` or those after `window.`, `document.`, `self.` or `top.`, or with a call of `location.replace` or `location.assign`, and the value is one string literal. It may send on when it holds such a statement elsewhere.
  - `<meta http-equiv="refresh">` counts when its delay is 5 seconds or less and its URL is not the page itself without the fragment. One inside `noscript` does not count.
  - `fail` when the page's text has fewer than 200 characters, and a script sends on for certain or a `<meta>` counts. `warn` when a `<meta>` counts on a page with more text, or when a script may send on and the page has fewer than 200 characters. A page with more text and only a script passes: the statement is then usually in a handler.
  - `judgeUnread` gives `warn` for an off-origin redirect with a hop to another hostname, and `pass` when only the scheme, the port or `www.` differs. For any other response it returns `null`.
- **`cache-headers`:** the lifetime is `max-age` of `Cache-Control`, or else `Expires` minus `Date` (0 when `Expires` is no date, the check's own clock when there is no `Date`). A validator is an `ETag` or `Last-Modified` header.
  - `pass`: `no-cache` or `no-store`; a lifetime of 3,600 seconds or less; or no lifetime but a validator.
  - `warn`: a lifetime above 3,600 and up to 86,400; above 86,400 with a validator; no lifetime, no validator and no `no-cache`; or an otherwise passing response whose `s-maxage` is above 86,400, as a shared cache can hold the old copy.
  - `fail`: a lifetime above 86,400 without a validator.
  - `llms.txt` is judged with the first page of the run (`ctx.pages[0]`): that page's verdict is the worse of the two, and the message then names `llms.txt`. A site without `llms.txt` is judged by its pages only. When `llms.txt` cannot be read, the first page keeps its own verdict.

Catalog text:
  - `no-login-wall`: `Rollcall's own check fails a page that answers 401 or that redirects to a sign-in page, and warns when a login is only likely. It does not judge the sign-in pages themselves.`
  - `login-wall-alternative`: `Rollcall's own check looks for a markdown version of up to 10 such pages, and warns when only some have one or when there is only an llms.txt.`
  - `no-bot-interference`: `Rollcall's own check sends up to 10 requests, one after another. Three that are refused or challenged fail; fewer, or only status 429, give a warning.`
  - `redirects-are-simple`: `A redirect to another hostname, except between a name and its www form, gives a warning. A page that only sends its reader on with a script or a meta refresh fails.`
  - `cache-headers`: `A lifetime of up to one hour passes, and more than 24 hours without an ETag or Last-Modified header fails.`

- [ ] **Step 1: Write failing tests.** `access.test.ts`: each line of `gateOf`, among them a header sign-in form on a page with 200 characters of text, `/login` in the page list, `/anmelden` with a password field and no redirect (`maybe`), and `notauth.example`; each sign of `challengeOf`, and a normal page with the `/cdn-cgi/challenge-platform/` script. Each rule: one case per filled cell. Interference: the exact number of requests asked for 1 page and for 12 pages; it stops after the third refusal; three 429 warn; two 403 warn; one rejection throws. Redirects: the body of a real single-page app shell with `window.location` in a condition warns; an HTTP to HTTPS hop passes. Cache: one case for each value above, on both sides of 3,600 and 86,400.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helper and the five checks, register them, edit the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check login walls, bot protection, redirects and caching natively`.

---

### Task 6: Page weight and hidden controls

**Files:**
- Create: `src/rules/html-text-size.ts`, `html-download-size.ts`, `content-starts-early.ts`, `aria-hidden-use.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `bytes`, `judgeUnread`, `lengthOf` (Task 1); `elements`, `visibleText`, `roleOf`, `tagOf`, `pageHtml`.
- Produces: nothing for later tasks.

All judge a page. "Text" is `visibleText` of the root without `<head>`, counted by `lengthOf`. It includes hidden elements, as most converters keep them.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `html-text-size` | The text fits in one read | 50,000 characters or fewer | Up to 100,000 | More than 100,000 | |
| `html-download-size` | A small document | 1,000,000 bytes or fewer | More, also when the page is over 5 MB | | |
| `content-starts-early` | Little text before the content | The text before the start has 2,000 characters or fewer, or is 10% or less of all text; and the start is within the first 100,000 characters of the HTML | More text comes before it, but it is no `fail`. Or the start is after the first 100,000 characters of the HTML | The text before the start is more than 50% of all text and more than 10,000 characters | No start is found |
| `aria-hidden-use` | No live control under `aria-hidden` | None of the others | An element that can take focus is, or is under, an element with `aria-hidden="true"`; the message gives the count and names the first | `<body>` or `<html>` has `aria-hidden="true"` | |

- `html-text-size` measures text, not a conversion to markdown, so link addresses and markup do not count. The numbers are those of the referenced spec, and this reading is the more lenient one.
- `html-download-size` has no `fail`: the referenced spec fails above 10 MB, and the scanner stops reading at 5 MB. For a truncated page, `judgeUnread` gives `warn` with `the page is larger than 5 MB`. For any other response it returns `null`.
- **Start of the content:** the first in document order of a `<main>` element or `role="main"`, an `<article>`, an `<h1>`, or a `<p>` with 80 or more characters of text that is not under `<nav>`, `<header>`, `<footer>` or `<aside>`. The text before it is `visibleText` with `ends` at that element. Its place in the HTML is `element.range[0]`, which `node-html-parser` gives in the parsed source. `parseHtml` can add a few characters to that source, which does not matter at this size.
- **Can take focus:** `<a>` and `<area>` with `href`; `<button>`, `<select>`, `<textarea>` and `<input>` that are not `disabled`, also not through a `<fieldset disabled>`, and `<input>` not of type `hidden`; `<summary>`, `<iframe>`, `<audio controls>`, `<video controls>`; `contenteditable` that is not `false`; `tabindex` of 0 or more. An element with a negative `tabindex` cannot. Nothing under `hidden`, `inert`, or an inline style with `display: none` or `visibility: hidden` can.
- `aria-hidden-use` warns and does not fail for controls, because a closed menu or dialog is often hidden by a stylesheet that the check does not read. `<body>` has no such excuse.

Catalog text:
  - `html-text-size`: `Up to 50,000 characters pass, and more than 100,000 fail.`
  - `html-download-size`: `More than 1,000,000 bytes give a warning. Rollcall's own check never fails this rule, because it reads no more than 5 MB of a page.`
  - `content-starts-early`: `Up to 2,000 characters of text, or 10% of all text, may come before the content. More than 10,000 characters that are also more than half of the text fail. Content that starts after the first 100,000 characters of the HTML gives a warning.`
  - `aria-hidden-use`: `Rollcall's own check fails the body, and warns about controls, because a stylesheet can take a hidden control out of reach.`

- [ ] **Step 1: Write failing tests:** one case per filled cell, and each threshold at its value and one above. `content-starts-early`: 1,900 characters of menu before a short article passes; a page with none of the start elements skips; 100,001 characters of inline `<style>` before `<main>` warn. `aria-hidden-use`: each kind of control, `tabindex="-1"`, a control under `inert`, `aria-hidden="false"`.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement and register the four checks,** with the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check page weight and hidden controls natively`.

---

### Task 7: Structured data

**Files:**
- Create: `src/own/json-ld.ts`, `src/own/page-kind.ts`, `src/rules/structured-data-valid.ts`, `structured-data-page-type.ts`, `structured-data-linked.ts`, `faq-structured-data.ts`, `site-identity.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: `test/own/json-ld.test.ts`, `test/own/page-kind.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `homePage`, `scriptText` (Task 1); `elements`, `textOf`, `isObject`.
- Produces:

```ts
// src/own/json-ld.ts
export interface Entity {
  types: string[];                    // without `schema:` or `http(s)://schema.org/`
  id: string | null;                  // `@id`, resolved against the page's URL
  properties: Record<string, unknown>;   // of every node with this `@id`, joined; `@` keys left out
  top: boolean;                       // the root of a block, or an entry of a root array or of `@graph`
}
export interface JsonLd {
  blocks: number;                     // JSON-LD scripts with text
  broken: Array<{ block: number; reason: string }>;      // counted from 1
  bare: number[];                     // blocks without `@context`, or without any `@type`
  entities: Entity[];
  references: Set<string>;            // `@id`s that another node points to
}
export function readJsonLd(root: HTMLElement, url: string): JsonLd;
export function microdataTypes(root: HTMLElement): Set<string>;            // from `itemtype`
export function microdataValue(root: HTMLElement, name: string): string | null;  // the first `itemprop` of that name
export function nameOf(value: unknown, data: JsonLd): string | null;       // a string, or the `name` of a node or of the entity it points to; the first of a list
export const ARTICLE_TYPES: ReadonlySet<string>;
export const PRODUCT_TYPES: ReadonlySet<string>;

// src/own/page-kind.ts
export type PageKind = { kind: 'article' | 'product'; why: string };
export function pageKind(page: Page): PageKind | null;                     // from the markup, never from JSON-LD
export function editorial(page: Page, data: JsonLd): string | null;        // why the page is editorial, or null
```

- `readJsonLd` reads each `<script>` whose `type`, without parameters, is `application/ld+json`. A script with white space only is ignored. `reason` is our own words with no content of the page: `is not JSON`, or `is not an object or a list`. It visits at most 10,000 nodes of a page, iteratively, and ignores the rest. Nodes without `@type` and with `@id` alone are references. Nodes with the same `@id` become one `Entity`, also over two blocks, and `top` is true when any of them is.
- `ARTICLE_TYPES`: `Article`, `NewsArticle`, `AnalysisNewsArticle`, `BackgroundNewsArticle`, `OpinionNewsArticle`, `ReportageNewsArticle`, `ReviewNewsArticle`, `BlogPosting`, `LiveBlogPosting`, `TechArticle`, `ScholarlyArticle`, `Report`, `AdvertiserContentArticle`, `SatiricalArticle`.
- `PRODUCT_TYPES`: `Product`, `ProductGroup`, `ProductModel`, `IndividualProduct`, `Vehicle`, `Car`, `Book`, `SoftwareApplication`, `WebApplication`, `MobileApplication`, `VideoGame`, `Service`, `Offer`, `AggregateOffer`.
- **`pageKind`, conservatively.** The site's root path is never either kind. `product`: a `<meta>` `og:type` of `product`, `product.item` or `og:product`, or a `<meta>` `product:price:amount`. `article`: a `<meta>` `article:published_time` with text, or exactly one `<article>` element that holds an `<h1>` and a `<time datetime>`. `og:type` of `article` alone, an `<article>` element alone and the path of the page are not enough. `<meta>` names are read from `property` or `name`. `product` is looked for first.
- **`editorial`:** `pageKind` is `article`, or the JSON-LD has an entity of `ARTICLE_TYPES`, and the path is not the site's root.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `structured-data-valid` | page | Blocks parse and are complete | Every block parses, none is `bare`, and no entity lacks a property of the list below | A block is `bare`, or an entity lacks one; the message names the type and the property | A block is `broken`; the message gives its number and the reason | The page has no JSON-LD |
| `structured-data-page-type` | page | The type fits the page | JSON-LD or microdata has a type that fits the kind of the page. Or the page has no known kind and has a type of either set | The page has a known kind, and its structured data has types, but none that fits; the message names them | The page has a known kind and no structured data | The page has no known kind and no type of either set: `no sign that the page is an article or a product page` |
| `structured-data-linked` | page | Entities point to each other | A reference leads to an entity of the page that has a `@type` | Two or more top entities, and some have an `@id`, but no reference leads to an entity of the page | Two or more top entities, and no node of the page has an `@id` | Fewer than two top entities, or no JSON-LD |
| `faq-structured-data` | page | A visible FAQ is marked up | A `FAQPage` or `QAPage` whose `mainEntity` holds a `Question`, or the microdata types `FAQPage` and `Question` | A `FAQPage` without a `Question`. Or a visible FAQ without a heading that says so, and no markup | A visible FAQ under a heading that says so, and no `FAQPage` or `QAPage` | No visible FAQ and no markup |
| `site-identity` | site | The home page names the site | An identity entity has a `name` | An identity entity without a `name`, or identity in microdata only | Neither | |

- **Properties that a type needs,** a short list that no reasonable entity lacks: `name` for `WebSite`, `Organization`, `Person`, `Product`, `Event`, `Recipe` and `VideoObject`; `headline` or `name` for each of `ARTICLE_TYPES`; `mainEntity` for `FAQPage`; `acceptedAnswer` or `suggestedAnswer` for `Question`; `itemListElement` for `BreadcrumbList`; `price`, `priceSpecification` or `lowPrice` for `Offer` and `AggregateOffer`; `startDate` for `Event`. Only top entities and entities with an `@id` on the page and more than `@id` and `@type` are asked, since a nested node may be a short mention. A missing one is `warn`, because schema.org itself demands none.
- For an article page, these types fit as well as `ARTICLE_TYPES`: `SocialMediaPosting`, `DiscussionForumPosting`, `QAPage`, `FAQPage`, `HowTo`, `Recipe`, `Review`, `Course`, `LearningResource`, `Event`, `JobPosting`, `VideoObject`, `PodcastEpisode`, `Dataset`. For a product page only `PRODUCT_TYPES` fit. A service page has no sign that can be trusted, so it is never called missing.
- A `broken` block may hold the right type. When the page has one, `structured-data-page-type` and `faq-structured-data` give `warn` in place of `fail`, and name `structured-data-valid` as the thing to fix first. `structured-data-linked` skips.
- `structured-data-linked` leaves `BreadcrumbList`, `WebPageElement` and `SiteNavigationElement` out of the count of top entities. A reference to an `@id` that the page does not define is allowed, as it may be on another page, but does not make a pass.
- **Visible FAQ:** a question is a heading, a `<summary>`, a `<dt>` or a `<button>` that is not under `<nav>`, `<header>`, `<footer>` or `<aside>` and whose text ends in `?` or `？`. Under a heading that says so: an `<h1>` to `<h4>` whose text is `FAQ`, `FAQs` or starts with `Frequently asked questions`, in any letter case, followed by 2 or more questions. Without such a heading: 3 or more `<summary>` or `<dt>` questions. Questions among headings alone are no FAQ, because articles are written that way.
- **Identity entity:** a type of `WebSite`, `Organization`, `Corporation`, `LocalBusiness`, `NewsMediaOrganization`, `EducationalOrganization`, `GovernmentOrganization`, `NGO`, `OnlineBusiness`, `OnlineStore`, `Store`, `ProfessionalService`, `Restaurant` or `Person`. Or any entity with a `name` and one of `address`, `telephone`, `contactPoint` or `logo`, which covers the narrower business types. It counts wherever it is in the page, also as the `publisher` of another entity. `site-identity` reads the page with `homePage`. A broken block on it gives `warn` in place of `fail`.

Catalog text:
  - `structured-data-valid`: `Rollcall's own check fails a block that is not JSON, and warns about one without @context or @type, and about an entity without a basic property such as its name.`
  - `structured-data-page-type`: `Rollcall's own check judges a page whose markup shows that it is an article or a product page, and does not guess at the others.`
  - `structured-data-linked`: `A page with fewer than two entities of its own is not judged.`
  - `faq-structured-data`: `A page counts as an FAQ when at least 2 questions follow an FAQ heading. Three questions in a list of questions without such a heading only give a warning.`

- [ ] **Step 1: Write failing tests.** `json-ld.test.ts`: the Review Focus cases; a type with each prefix; `@type` as a list; 200,000 nested arrays do not throw; 10,001 nodes; a trailing comma is `broken`; a block of white space; a relative `@id` (`#org`) and its absolute form are one entity. `page-kind.test.ts`: each sign; a WordPress About page (`og:type` `article`, one `<article>` with an `<h1>`, no `<time>`) is no article; a list page with several `<article>` elements is none; the root path is none. Each rule: one case per filled cell, and `warn` in place of `fail` beside a broken block.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the two helpers and the five checks, register them, edit the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check structured data natively`.

---

### Task 8: Editorial and trust pages

**Files:**
- Create: `src/rules/content-dates.ts`, `author-attribution.ts`, `trust-pages.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `editorial`, `readJsonLd`, `nameOf`, `microdataValue`, `ARTICLE_TYPES` (Task 7); `homePage`, `lengthOf` (Task 1); `labelReader`, `textOf`, `titled` (`src/own/labels.ts`).
- Produces: nothing for later tasks.

| Rule | Judges | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- | --- |
| `content-dates` | page | A date a machine can read | A valid date in one of the places below; the message names the place and the date | A date is there, but none is valid; the message gives the first | An editorial page with no date in any of these places | The page is not editorial |
| `author-attribution` | page | The author in structured data | An article entity's `author` has a name by `nameOf`, is a URL string, or points to an `@id` that the page does not define. Or microdata has an `author` with text | The article entity has an `author` without a name. Or the author is only in `<meta name="author">`, `<meta property="article:author">` or a `rel="author"` link. Or a JSON-LD block is broken | An editorial page that names no author in any of these places | The page is not editorial |
| `trust-pages` | site | About, contact and privacy pages | All three are found with content | One or two are found with content; the message names the ones that are missing or short. Or none is, on a site in a language the check does not know | None of the three is found with content | |

- **Dates:** `datePublished` or `dateModified` of an entity of `ARTICLE_TYPES`; `<meta>` `article:published_time` or `article:modified_time`; `itemprop` `datePublished` or `dateModified` (its `content`, `datetime` or text); a `<time datetime>` inside an `<article>` or `<main>`. Valid is `YYYY-MM` or `YYYY-MM-DD`, with or without a time after `T` or a space, whose month and day exist. How old the date is does not matter.
- A broken JSON-LD block turns the `fail` of `content-dates` into `warn`, as in Task 7.
- **Finding a trust page.** The check looks at the links of the home page (`<a href>`, all of them, also in the footer and in hidden menus) and takes, for each kind, the first whose text or last path segment matches:

| Kind | Text, or path segment with `-` and `_` as spaces, equals or starts with |
| --- | --- |
| About | `about`, `who we are`, `our story`, `company`, `team`, `über`, `ueber`, `impressum`, `imprint`, `à propos`, `a propos`, `qui sommes`, `mentions légales`, `sobre`, `quiénes somos`, `quienes somos`, `chi siamo`, `over ons` |
| Contact | `contact`, `get in touch`, `kontakt`, `nous contacter`, `contacto`, `contáctanos`, `contato`, `contatti`, `support`, `help` |
| Privacy | `privacy`, `data protection`, `datenschutz`, `confidentialité`, `politique de confidentialité`, `privacidad`, `política de privacidad`, `privacidade`, `política de privacidade`, `informativa sulla privacy`, `privacybeleid`, `legal` |

- For a kind without such a link, it tries `/about`, `/contact` or `/privacy`, one request each. So the check makes at most 3 requests beside the home page.
- **With content:** the page answers 200 with HTML, its final URL is not the home page, its body is not the home page's body, and its text without `<nav>`, `<header>` and `<footer>` has 200 characters or more. A contact page needs 1 character or more, because a form or an address is enough. A `mailto:` or `tel:` link counts as the contact page. A link to another origin counts as found and is not requested: many sites share one policy.
- **Languages:** none found is a `fail` only when `<html lang>` is missing, empty or starts with `en`, `de`, `fr`, `es`, `pt`, `it` or `nl`. In any other language it is `warn`.
- When a page of a kind cannot be read (429, 5xx, a rejected request) the kind is unknown. The check throws that reason when any kind is unknown and the others do not already give `warn`.

Catalog text:
  - `content-dates`: `Rollcall's own check judges a page whose markup or structured data shows that it is an article.`
  - `author-attribution`: the same sentence, then: `It warns when only a meta element or a link names the author.`
  - `trust-pages`: `Rollcall's own check looks for them among the links of the home page and at /about, /contact and /privacy. The first and the last need at least 200 characters of text. It fails when it finds none of the three, and warns when some are missing.`

- [ ] **Step 1: Write failing tests:** one case per filled cell. Dates: `2026-02-30` and `March 3` are not valid; `2026-02-28T10:00:00+01:00` is. Author: a list of authors, an author by `@id` that is on the page, one that is not, a string. Trust pages: German link texts; a site that answers every address with its home page; a Japanese site without a match warns; a link to a policy on another origin makes no request there; at most 4 requests in all.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement and register the three checks,** with the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check dates, authors and trust pages natively`.

---

### Task 9: Documentation and full verification

**Files:**
- Modify: `README.md`, `docs/catalog.md`, `test/catalog.test.ts`, `site/` only where `site/test/facts.test.ts` asks for it

- [ ] **Step 1: Add a test to `test/catalog.test.ts`:** every rule of the profile `content` whose `reach` is `local` or `public` is a key of `CHECKS`. Expected: it passes, since all tasks above are done.
- [ ] **Step 2: Update `README.md`,** only what a caller sees change:
  - In the table of where each scanner sends requests, and in the paragraph on keeping a scan local: `rollcall` also requests the links of `llms.txt`, also on other hosts.
  - "How pages are judged": a page that answers 401 or 403, that redirects to another origin or that is over 5 MB is still judged by the few checks whose rule is about that, such as `no-login-wall` and `redirects-are-simple`.
  - "Requests": a check can ask for more than the page, such as its markdown version. `no-bot-interference` repeats requests for a few pages on purpose, one after another, so "Each URL is fetched once" gets that exception. `nlweb-ask` and `agent-search` each send one query, which the site's own search or model then answers.
  - The preview note stays, because other profiles still have rules without a check. Say that the `content` profile has none left.
- [ ] **Step 3: Update `docs/catalog.md`:** in the row for `description`, a rule with a threshold of the own scanner states it there. No `reach` changed, so the section on hosted rules stays.
- [ ] **Step 4: Run everything:** `npm run typecheck && npm run test:coverage && npm run typecheck:scripts && npm run test:scripts && npm run lint:workflows && npm run build && git status --short`. From `site/`: `npm run typecheck && npm test`. Expected: all pass at 100% coverage, and nothing uncommitted under `dist/`.
- [ ] **Step 5: Run it for real.** Start `node scripts/serve-fixture-site.mts &`, then `node dist/cli.js scan http://localhost:8787/ --scanners rollcall --profile content --output-dir <scratch folder>/own`. Read `scorecard.md` as the owner of that site would: no rule is under "not checked yet", each `fail` is true of the fixture, and no rule under "Could not be checked" is there because of a fault in a check. Stop the server by its process id.
- [ ] **Step 6: Run it once against the project's own site,** `https://agentic-rollcall.andrewconnell.com/`, with `--profile content`. For each `fail`, open the page or file and confirm it by hand. A wrong one is a bug in the check: fix it, with a test, in a commit of its own.
- [ ] **Step 7: Commit** `docs: describe the checks of the content profile`.
