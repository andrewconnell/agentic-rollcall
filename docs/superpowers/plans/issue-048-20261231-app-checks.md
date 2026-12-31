# App profile checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every rule of the `app` profile a check in the own scanner, so that a run with `--profile app` has no rule under "not checked yet", and let the weekly canary show where the own scanner and the others disagree.

**Architecture:** One module per rule in `src/rules/`, under the rule's id. Many of these rules make sense only when the site has an API, an MCP server or an OAuth server, so three shared surveys in `src/own/` answer that once per run: `api.ts`, `mcp.ts` and `oauth.ts`. They read the files a site publishes for agents through `agent-files.ts`. The engine gains a DNS lookup, a POST that only the MCP survey uses, and an `Origin` header for the CORS check.

**Tech Stack:** TypeScript (erasable syntax, `strict`), Node 24, Vitest with the 100% coverage gate, `node-html-parser`, `yaml` (already bundled), `node:dgram`, `node:net` and `node:dns`, esbuild bundles in `dist/`. No new dependency.

**Spec:** [`docs/specs/issue-044-20261230-own-scanner-design.md`](../../specs/issue-044-20261230-own-scanner-design.md). This plan is the `app` part of step 2 of its "Steps", with the canary change ([#48](https://github.com/andrewconnell/agentic-rollcall/issues/48), epic [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)). In the repository it is `docs/superpowers/plans/issue-048-20261231-app-checks.md`.

## Global Constraints

- Never open or copy from `github.com/isagentready/isagentready`. A check follows the standards in its rule's `references` and the rule's own `description`. Code, messages and descriptions are our own words, with no run of four or more words shared with a scanner's text.
- The rule's `description` in `catalog/rules.json` is what a site owner is held to. Each task adds the sentences it lists under "Catalog text" to the end of the description. Code, table and description must agree.
- A false `fail` is worse than a false `pass`. When the evidence is ambiguous, the verdict is `warn`, `pass` or `skip`, as the tables say.
- A rejected request, status 429, status 500 or above, or a file over 5 MB gives `error`, by throwing. The only exceptions are written in the tasks: guessed addresses (Task 4) and the first MCP request (Task 6).
- Requests go only through `ctx.fetcher` and `ctx.lookup`. The fetcher's limits stay: 4 at once, 100 ms between requests to one host, 20 seconds, 5 MB, 10 redirects.
- **Nothing on a site may change.** `fetcher.post` is called from `src/own/mcp.ts` only, with the methods `server/discover`, `initialize`, `notifications/initialized` and `tools/list`. No check calls a tool, an OAuth endpoint, an agent endpoint, or an API operation other than the `GET` calls of Task 5. No check sends a credential.
- A URL that a file of the site names is asked only when `mayAsk` (Task 1) allows it: a public site must not send the scanner to a private address.
- Every walk over a page, a JSON value or a stream is iterative and linear in its size. No check climbs `parentNode` for each element. `$ref` chains stop after 10 steps. No regular expression may backtrack over a hostile body.
- A reply counts as a file only when it has the members its format requires. A site may answer 200 with one HTML shell or one JSON body for every address, and nothing is found there.
- `any` only with a `// reason:` comment. Parsed JSON, YAML and DNS bytes are `unknown` or raw bytes, narrowed before use with `isObject` from `src/adapters/shared.ts`.
- Relative imports name the `.ts` file. `npm run test:coverage` stays at 100%.
- Register each check in `CHECKS` in `src/rules/index.ts`, and remove its id from `scripts/unchecked-rules.txt`. Add each check that judges pages to the list in `test/rules/page-checks.test.ts`, in the order of `CHECKS`.
- Aggregate mode does not change: its snapshots and `test/fixtures/report.json` stay byte-identical, except where a snapshot prints a description that a task edits. After `npx vitest run -u`, read that diff.
- `README.md` lists no thresholds and no counts of rules.
- After any change under `src/` or `catalog/`: `npm run build`, and commit `dist/` with it.
- Commit messages are Conventional Commits with the footer `related #48`. Ordered lists in markdown use `1.` for every item.
- The branch is stacked on the work of #47, which checks the rules that `app` shares with `docs` (`link-headers`, `developer-docs-linked`, `agent-skills-index`, `sdk-or-cli`). Before writing a helper, look whether #46 or #47 added one that does the same, and use it. Where its signature differs from this plan, keep the existing one and say so in the report.
- Out of scope: checks of rules outside this plan, rules with `reach: browser` such as `webmcp-tools`, new rules, fix prompts, add-ons.

## Review Focus

- **A resolver that does not pass on SVCB records.** Some answer "no error, no records" for every type they do not know, which looks like a domain without records. `dns-aid` must give `error` there, not `fail`. (Tasks 1 and 3)
- **An address ending in `/mcp` that is a web page about MCP,** linked from the home page or `llms.txt`. It must not be sent a POST, and no MCP rule may fail because of it. (Task 6)
- **MCP servers of both generations.** Revision 2026-07-28 has no `initialize`; older servers know nothing else, and some answer the newer request with 500 or keep the stream open. Both must pass. (Task 6)
- **An OpenAPI document whose server is `/`, on the host of the website.** A missing address then shows the website's own 404 page, which says nothing about the API's errors. A server of `http://localhost:3000` left in the document must never be asked. (Tasks 4 and 5)
- **A site without an API, sign-in or MCP server** that runs the default profile `all`. The rules that are only for those sites give `skip` with the reason. (Tasks 3, 4, 5, 6 and 7)

## Absent: fail or skip

| When the thing is absent | Rules | Why |
| --- | --- | --- |
| `fail` | `ai-catalog`, `dns-aid`, `auth-md`, `personal-agent-protocol` | The description asks it of the site without a condition. Profiles and exclusions are how an owner says that the rule does not apply. |
| `skip` without a sign of an API | `api-catalog`, `openapi-published`, `openapi-detail`, `openapi-works`, `api-errors`, `api-rate-limits`, `cors-policy` | The description starts from "a site with APIs", "an HTTP API" or "the API". The sign is `ApiSite.sign` (Task 4). |
| `skip` without a sign of an MCP server | `mcp-server-responds`, `mcp-server-card`, `mcp-server-card-complete` | "The advertised MCP endpoint", "each MCP server of the site". The sign is an entry of `mcpServers` (Task 6). |
| `skip` without a sign of OAuth | `oauth-server-metadata`, `oauth-protected-resource`, `oauth-chain-complete` | "A site with its own OAuth server", "a site with protected resources", "the server that the site names". The sign is in `signIn` (Task 7). |
| `skip` without a sign of an agent, of selling, or of tasks | `a2a-agent-card`, `pricing-page`, `agent-task-access` | "A site that runs an agent", "that sells something", "that expects agents to act". Each sign is in the rule's task. |
| `skip` on a page without such fields, buttons or forms | `form-labels`, `form-autocomplete`, `button-names`, `webmcp-form-descriptions`, `webmcp-safe-submit` | There is nothing on the page to judge. |

No rule changes its `reach`.

---

## File structure

| File | Responsibility |
| --- | --- |
| `src/own/dns.ts` | DNS queries for SVCB, HTTPS and TXT records to the resolver of the machine |
| `src/own/local.ts` | Which hosts are private or local (moved from `src/inputs.ts`), and `mayAsk` |
| `src/own/fetcher.ts` | Gains `origin` on a variant, and `post` |
| `src/own/check.ts` | `SiteContext` gains `dns`, `lookup` and `version`; gains `perRun`, `readJsonObject` |
| `src/own/links.ts` | The links of the home page (moved from `trust-pages`), `<link>` elements and `Link` headers |
| `src/own/controls.ts` | Form controls, buttons, their names, and WebMCP forms |
| `src/own/agent-files.ts` | `ai-catalog.json` and `poppy.json` |
| `src/own/openapi.ts` | Reads an OpenAPI document and its operations |
| `src/own/api.ts` | Whether the site has an API, its description and its addresses |
| `src/own/api-calls.ts` | The few `GET` calls made to the API |
| `src/own/mcp.ts` | The site's MCP servers, their cards, and the opening exchange |
| `src/own/oauth.ts` | Protected-resource documents, issuers and server metadata |
| `src/rules/<rule-id>.ts` | One check per rule |
| `scripts/canary-report.mts` | Gains the list of rules where the own scanner differs |

---

### Task 1: Engine additions

**Files:**
- Create: `src/own/dns.ts`, `src/own/local.ts`, `src/own/links.ts`
- Modify: `src/types.ts`, `src/run.ts`, `src/inputs.ts`, `src/own/config.ts`, `src/own/fetcher.ts`, `src/own/check.ts`, `src/adapters/rollcall.ts`, `src/rules/trust-pages.ts` (imports `pageLinks`), `test/rules/context.ts`, and the tests that build a `Deps` by hand
- Test: `test/own/dns.test.ts`, `test/own/local.test.ts`, `test/own/links.test.ts`, `test/own/fetcher.test.ts`, `test/own/check.test.ts`, `test/own/config.test.ts`, `test/adapters/rollcall.test.ts`

**Interfaces:**
- Produces:

```ts
// src/types.ts
export type DnsType = 'SVCB' | 'HTTPS' | 'TXT';
export type DnsRecord =
  | { type: 'SVCB' | 'HTTPS'; priority: number; target: string }   // lower case, no final dot; '' for the root name
  | { type: 'TXT'; text: string };                                 // its strings joined
// Deps gains; [] when the name or the type does not exist, rejects when there was no answer
lookup: (name: string, type: DnsType) => Promise<DnsRecord[]>;

// src/own/dns.ts
export interface DnsTransport {
  servers(): string[];                                             // as node:dns getServers() writes them
  udp(server: string, query: Uint8Array, signal: AbortSignal): Promise<Uint8Array>;
  tcp(server: string, query: Uint8Array, signal: AbortSignal): Promise<Uint8Array>;
}
export function encodeQuery(id: number, name: string, type: DnsType): Uint8Array;
export function decodeAnswer(message: Uint8Array, id: number, type: DnsType):
  { truncated: boolean; code: number; records: DnsRecord[] };      // throws on a message that cannot be read
export const liveTransport: DnsTransport;
export function createLookup(transport: DnsTransport, startTimer: Deps['startTimer']): Deps['lookup'];

// src/own/local.ts
export function isLocalHost(hostname: string): boolean;            // moved from src/inputs.ts, unchanged
export function mayAsk(ctx: SiteContext, url: string | URL): URL | null;

// src/own/fetcher.ts
export interface FetchVariant { accept?: string; userAgent?: string; again?: number; body?: false; origin?: string }
export interface PostOptions { headers?: Record<string, string>; ends?: (line: string) => boolean }
export interface Fetcher {
  get(url: string, variant?: FetchVariant): Promise<Fetched>;
  post(url: string, json: unknown, options?: PostOptions): Promise<Fetched>;
}

// src/own/check.ts
export interface SiteContext {
  site: string; fetcher: Fetcher; pages: string[];
  dns: string[]; lookup: Deps['lookup']; version: string;          // version of this tool
}
export function perRun<T>(work: (ctx: SiteContext, key: string) => Promise<T>): (ctx: SiteContext, key?: string) => Promise<T>;
export type JsonFile = { url: string; response: Fetched; value: Record<string, unknown> } | { none: string };
export function readJsonObject(ctx: SiteContext, url: string, accept?: string): Promise<JsonFile>;
export type Failed = { error: unknown } | null;                    // the first address a survey could not read

// src/own/links.ts
export interface PageLink { url: URL; text: string; segment: string }
export function pageLinks(root: HTMLElement, base: URL): { pages: PageLink[]; direct: boolean };   // `linksOf` of trust-pages
export interface RelLink { url: string; rels: string[]; type: string }                             // rels and type in lower case
export function headerLinks(value: string, base: string): RelLink[];
export function relLinks(home: { url: string; response: Fetched; root: HTMLElement }): RelLink[];  // Link header, then <link>

// test/rules/context.ts
// Canned's function form gets a third argument: request: { method: string; body: string }
export interface World { dns?: Record<string, DnsRecord[] | Error>; hosts?: string[] }   // key: 'SVCB _agents.a.test'
// context() gains a third parameter and judge() a fifth: `world: World = {}`; hosts defaults to ['a.test']
```

**DNS:**
- Node's own resolver functions refuse the types SVCB and HTTPS (checked with Node 24), so `src/own/dns.ts` builds the query itself: one question, recursion desired, class IN, type 64, 65 or 16. It asks the first 2 servers of `getServers()`, which is the resolver of the machine, port 53 unless the entry names one, `[v6]:port` included.
- A UDP answer with the truncated bit is asked again over TCP, with the 2-byte length in front. An answer counts only when its id and the response bit match.
- Code 0 gives the records of the asked type, and code 3 gives `[]`. Any other code tries the next server. Records of other types, such as the CNAMEs of a chain, are passed over. Name compression follows at most 20 pointers.
- Each server gets 5 seconds, through `startTimer`. When no server answered, the lookup rejects with `no DNS answer for <name> (<type>)`, with the last reason as `cause`. With an empty list of servers it rejects too.
- `liveEnv` in `src/run.ts` sets `lookup: createLookup(liveTransport, startTimer)`.

**The config file:** every entry of `dns` must be a host name. `URL.parse('http://' + entry)` must give a URL whose `hostname` is the only part set, that is no IP address, and is at most 230 characters. The parsed `hostname` is kept, so an IDN is in its ASCII form. Otherwise: `'dns' entry <n> must be a host name, such as example.com`.

**The fetcher:**
- `origin` sends an `Origin` header and is part of the key that keeps a response.
- `post` sends `JSON.stringify(json)` with `content-type: application/json`, the scanner's `User-Agent` and `options.headers`. It shares the queue, pause, time and size limits with `get`. Its answer is not kept. It follows 307 and 308 with the same body, and returns any other redirect as the answer.
- `ends` is asked for each whole line of the body as it arrives, without its line end. When it says `true`, the download stops and `body` holds what was read. Look for the line end only in the new chunk and keep the rest as a list of pieces: a body of 5 MB without a line end must stay linear.

**The rest:**
- `mayAsk` gives the parsed URL, or `null` when it is no `http(s)` URL, carries credentials, or has a local host while the host of `ctx.site` is not local.
- `perRun` keeps the promise per `SiteContext` object and key (default `''`) in a `WeakMap`, so that several checks share one survey.
- `readJsonObject` throws as `readFile` does. `none` says why the reply is no such file: `answered <status>`, `is HTML, not JSON`, `is not JSON`, or `is not a JSON object`. The media type is not looked at.
- `headerLinks` reads `<target>; name=value; name="value"` lists. A `;` or `,` inside quotes or angle brackets does not split. `rel` holds one or more relations, set apart by white space. An entry whose target is no URL is left out.

- [ ] **Step 1: Write failing tests.**
  - `dns.test.ts`: the bytes of a query for `_index._agents.a.test`; an SVCB answer with a compressed owner name, priority 1 and target `catalog.a.test`; a target of `.` gives `''`; a TXT record of two strings; a CNAME before the record; code 3; code 2 on the first server and an answer from the second; a truncated UDP answer that is whole over TCP; a wrong id; a pointer loop throws; a cut-off message throws; a time limit; no servers. `liveTransport` runs against a `node:dgram` and a `node:net` server on 127.0.0.1.
  - `fetcher.test.ts`: `origin` is sent and is a request of its own; `post` sends the body and headers, is not kept, follows a 307 with its body, returns a 302, stops at `ends`, and reads 5 MB without a line end quickly.
  - `local.test.ts`: `mayAsk` for a public site with `http://localhost:3000`, `http://10.0.0.1`, `ftp:`, credentials and another public host; a local site with a local address.
  - `links.test.ts`: `</a>; rel="service-desc"; type="application/json", </b,c>; rel="x y"`; a `<link>` in the body; relative addresses.
  - `config.test.ts`: `https://a.test`, `a.test/x`, `a.test:53`, `127.0.0.1` and `a b` are refused; `münchen.example` becomes `xn--mnchen-3ya.example`.
  - `rollcall.test.ts`: a check sees the `dns` of the options, `deps.lookup` and the version. `check.test.ts`: `perRun` runs once for one context and twice for two; every `none` of `readJsonObject`.
- [ ] **Step 2: Run `npx vitest run test/own test/adapters`.** Expected: the new tests fail.
- [ ] **Step 3: Implement,** and extend `test/rules/context.ts`. Each hand-built `Deps` gains a `lookup` that gives `[]`.
- [ ] **Step 4: Run `npm run typecheck && npx vitest run`.** Expected: pass, with the tests of `trust-pages` and `inputs` unchanged.
- [ ] **Step 5: `npm run build`, then commit** `feat: give the own scanner's checks DNS lookups and a guarded POST`.

---

### Task 2: Forms and buttons

**Files:**
- Create: `src/own/controls.ts`, `src/rules/form-labels.ts`, `form-autocomplete.ts`, `button-names.ts`, `webmcp-form-descriptions.ts`, `webmcp-safe-submit.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `test/rules/page-checks.test.ts`
- Test: `test/own/controls.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `elements`, `isHidden`, `tagOf`, `roleOf`, `oneLine` (`check.ts`); `labelReader`, `textOf`, `titled` (`labels.ts`).
- Produces, in `src/own/controls.ts`:

```ts
export interface Field { element: HTMLElement; type: string; name: string; label: string; placeholder: string; unsure: boolean }
export function fieldsOf(root: HTMLElement): Field[];              // `label` is its accessible name without the placeholder, '' for none
export interface Button { element: HTMLElement; name: string; unsure: boolean }
export function buttonsOf(root: HTMLElement): Button[];
export interface ToolForm { form: HTMLElement; tool: string; description: string; fields: Field[]; submits: string[] }
export function toolForms(root: HTMLElement): ToolForm[];          // forms with toolname, tooldescription or toolautosubmit
```

- **Fields** are `<input>` except the types `hidden`, `submit`, `button`, `reset` and `image`, `<select>` and `<textarea>`. Left out: what is under `isHidden`, has `disabled` or `tabindex="-1"`, or has an inline `style` with `display:none` or `visibility:hidden` on itself or on an element around it. `type` is in lower case, `text` for none, `select` and `textarea` for those elements.
- **`label`**, first that is not empty: `aria-labelledby`, `aria-label`, the text of a `<label for>` with its id, the text of the outermost `<label>` around it, `title`. The text of a label leaves out the `<select>`, `<textarea>` and `<button>` in it. Collect the labels in one walk, and walk only outermost ones, as `inMicrodata` in `src/own/page-kind.ts` does.
- **`unsure`**: a class of the element matches `/hidden|sr-only|visually|honeypot|hp-|captcha/i`, so a style sheet may keep it from everyone.
- **Buttons** are `<button>`, an element whose role is `button`, and `<input>` of type `submit`, `reset`, `button` or `image`, with the same ones left out. The name is `aria-labelledby`, else `textOf`, else `value` for the first three input types, `alt` for `image`, else `title`. `submit` and `reset` have a name without a `value`, because the browser gives one.
- **A form's fields** also count when they name it by `form="<id>"`. `submits` are the names of its submit buttons.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `form-labels` | Each field has a label in the markup | Every field has a `label` | Every field without one has a placeholder or is `unsure` | A field has neither `label` nor placeholder and is not `unsure`; the message gives the count and the first field's type and `name` | The page has no field |
| `form-autocomplete` | Each personal field has a valid `autocomplete` | Every personal field has one | Some have none, `off`, or a value that is no token. Or none has, and there are 1 or 2 of them | 3 or more personal fields, and none has an `autocomplete` attribute at all | The page has no personal field |
| `button-names` | Each button has a name | Every button has a name | Every button without one is `unsure` | Another button has no name; the message gives the count and the first one's `id` or `class` | The page has no button |
| `webmcp-form-descriptions` | Name, description and described parameters | Every tool form has a valid name and a description, and every parameter is described | A name that is not valid or says nothing. Or some parameters are not described | A form lacks `toolname` or `tooldescription`, or they are empty: the browser then offers no tool. Or a form has parameters and none is described | The page as served has no tool form |
| `webmcp-safe-submit` | Sensitive forms wait for the user | No tool form has `toolautosubmit`, or none that has it is sensitive | Such a form is sensitive by a word only | Such a form is sensitive by a field, or by the first word of its `toolname` | The page as served has no tool form |

- **Personal fields:** type `email` or `tel`. Or the `name`, else the `id`, split into words at `-`, `_`, `.`, brackets, digits and letter case, holds in a row: `email`, `phone`, `first name`, `last name`, `full name`, `given name`, `family name`, `street`, `address line`, `postcode`, `postal code`, `zip code`, `zip`. A field of type `search`, `checkbox`, `radio` or `file` is none.
- **Valid `autocomplete`:** the last word, after an optional `webauthn`, is an autofill field name of the HTML standard. The list is a constant.
- **Tool names:** valid is 1 to 128 characters of ASCII letters, digits, `_`, `-` and `.`. A name says nothing when it is, in lower case and without digits, `form`, `tool`, `submit`, `action`, `test`, `mytool` or `untitled`.
- **Parameters** are the form's fields with a `name`. One is described by `toolparamdescription`, by its `label`, or by `aria-description`, because the browser takes those in turn. Radio buttons of one name are one parameter, described when any of them is.
- **Sensitive by a field:** a field of type `password`, or one whose `autocomplete` starts with `cc-`. **By the name:** the first word of `toolname` is `delete`, `remove`, `pay`, `purchase`, `buy`, `checkout`, `transfer` or `withdraw`. **By a word only:** one of these is a whole word of a submit button's name or of the last path segment of `action`.
- `toolautosubmit` counts by presence, as every boolean attribute does.

**Catalog text:**
  - `form-labels`: `Rollcall's own check warns when a placeholder is all that names a field.`
  - `form-autocomplete`: `Rollcall's own check fails a page with at least 3 such fields when none has the attribute, and warns when only some lack it or fewer are there. It knows the fields by their type or English name.`
  - `button-names`: `A button that a style sheet may hide gives a warning only.`
  - `webmcp-form-descriptions`: `Rollcall's own check reads the form attributes in the HTML as served. A field's visible label counts as its description.`
  - `webmcp-safe-submit`: `Rollcall's own check fails such a form when it has a password or card field, or when its tool name starts with a word such as pay or delete. A word on its button alone gives a warning.`

- [ ] **Step 1: Write failing tests.** `controls.test.ts`: a wrapping label with a `<select>` in it whose options are not its text; a label with only an `<svg>`; an empty label before a `title`; a honeypot by class and one by `tabindex="-1"`; 100,000 nested `<label>` elements stay fast; a field in no form that names one; an icon button with an `<svg><title>`. Each rule: one case per filled cell. Autocomplete: `shipping street-address`, `username webauthn`, `nope`; `billingAddress1` alone is no personal field, and `address_line_1` is. Safe submit: `toolname="search-orders"` with `toolautosubmit` passes; `remove-item` fails.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement and register the five checks,** after `imageAltText` and `linkText` in `CHECKS`, with the catalog text, `scripts/unchecked-rules.txt` and the list in `page-checks.test.ts`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check forms, buttons and WebMCP forms natively`.

---

### Task 3: Files and records for agents, and pricing

**Files:**
- Create: `src/own/agent-files.ts`, `src/rules/ai-catalog.ts`, `personal-agent-protocol.ts`, `a2a-agent-card.ts`, `dns-aid.ts`, `pricing-page.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`, `README.md` and `examples/rollcall.yml` (the `dns` key)
- Test: `test/own/agent-files.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `readJsonObject`, `perRun`, `Failed`, `mayAsk`, `relLinks`, `pageLinks`, `ctx.lookup` (Task 1); `homePage`, `readLlmsTxt` (`src/rules/llms-txt.ts`), `markdownLinks`.
- Produces, in `src/own/agent-files.ts`:

```ts
export interface CatalogEntry { type: string; url: string | null; data: Record<string, unknown> | null; fault: string | null }
export interface AiCatalog { url: string; wellKnown: boolean; entries: CatalogEntry[]; faults: string[] }
export const aiCatalog: (ctx: SiteContext) => Promise<AiCatalog | { none: string }>;
export const poppy: (ctx: SiteContext) => Promise<{ url: string; finalUrl: string; value: Record<string, unknown> } | { none: string }>;
export interface PoppyApi { type: string; url: string }
export const poppyApis: (value: Record<string, unknown>) => PoppyApi[];   // entries with both as strings
```

- `aiCatalog` reads `/.well-known/ai-catalog.json`. When that is no catalog, it reads the first `rel="ai-catalog"` link of the home page (`wellKnown: false`). A catalog is an object with an `entries` array. An entry's `type` is also read from `mediaType`, and its `url` is made absolute. A `fault` names what an entry lacks: a string `identifier`, a type, or exactly one of `url` and `data`. `faults` has a missing `specVersion`. Only the first 200 entries are read.
- `poppy` accepts an object with a `protocol_version` or an `organization`.
- Both throw when their file could not be read. The surveys of Tasks 4, 6 and 7 catch that, and a home page or `llms.txt` that cannot be read, and keep the first such reason in `failed`.
- `aiCatalog` needs the home page only for the linked address: when `homePage` throws, it goes by the well-known file alone.

All judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `ai-catalog` | A catalog at the well-known address, and a link to it | One or more entries, no fault, and linked | It has faults, has no entry, or is not linked. Or it is only at a linked address | None at either address | |
| `personal-agent-protocol` | `/.well-known/poppy.json` | No fault | There is one, with faults; the message names the first 3 | None | |
| `a2a-agent-card` | `/.well-known/agent-card.json` | A card with every required member | A card that lacks some. Or a card only at `/.well-known/agent.json`, or only where the catalog says | None can be read, but the site names an A2A agent | None, and the site names no A2A agent |
| `dns-aid` | Records under `_agents` for each host of `dns` | Each host has a record | Some hosts have. Or the index record's target has a label that starts with `_`, which no certificate covers | No host has | |
| `pricing-page` | A page with prices as text | A pricing page with a price in its text | A pricing page without one. Or no pricing page, but the home page links to a cart or checkout | The home page links to a pricing page, that link answers 404 or 410, and no other pricing page is found | No pricing page, and no sign of selling |

- **Linked** (`ai-catalog`): a `rel="ai-catalog"` link of the home page, or any `<a>` of the home page or link in `llms.txt`, leads to the file.
- **Faults of `poppy.json`:** `protocol_version` is not `major.minor`; no `organization.name`; `organization.domain` is not the host that served the file (with its port when it is not 443), in any letter case; none of `agent`, `apis` and `web` is there; an `endpoint` or `url` in `agent.protocols`, `apis`, `web` or `tasks` is not `https:`; the final URL's path is not `/.well-known/poppy.json`. On a local site, `http:` is no fault.
- **Required members of an agent card:** `name`, `description`, `version`, `skills` as an array, and an address: a `supportedInterfaces` entry with a `url`, or the older top-level `url`. A reply counts as a card only with `name` and one of `skills`, `supportedInterfaces` and `url`.
- **The site names an A2A agent** when `aiCatalog` has an entry of type `application/a2a-agent-card+json`, or `poppy.json` has an `agent.protocols` entry of type `a2a`. The card of the catalog entry is read, from `url` when `mayAsk` allows it or from `data`.
- **`dns-aid`:** for each host, in this order, until one is found: `SVCB` then `TXT` at `_index._agents.<host>`, `_agents.<host>`, `_mcp._agents.<host>` and `_a2a._agents.<host>`. For a host that starts with `www.`, then the same without it. The first 5 hosts are read.
  - Any SVCB record counts. A TXT record counts only when it holds a `key=value` pair whose key is `proto`, `path`, `well-known`, `alpn`, `port` or `desc-ref`, so that an SPF record under a wildcard does not.
  - A found record is compared with the same type at `_rollcall-none.<host>`. The same record there is a wildcard, and does not count.
  - Before a `fail` or a `warn` for a missing host, the check asks the resolver for the `HTTPS` record of `cloudflare.com`, which has one. When none comes back, it throws `the resolver of this machine passes on no SVCB or HTTPS records, so the records of <host> cannot be judged`. Say in a comment why: this was seen on a real build machine.
- **Finding the pricing page:** the first link of the home page whose text or last path segment, in lower case and with `-` and `_` as spaces, equals or starts with `pricing`, `prices`, `plans`, `our plans`, `preise`, `tarifs`, `precios`, `prezzi`, `preços`, `prijzen`, `料金`, `価格`, `价格`, `價格`, `定价`, `가격` or `요금`. `plans` counts only when it is the whole text or is followed by `and` or `&`. Without such a link: `/pricing`, then `/plans`. A link to another origin counts when `mayAsk` allows it.
  - The page must answer 200 with HTML and not be the home page, by the tests that `ask` in `trust-pages` uses. Export that part of `ask` from `src/own/links.ts` as `pageBeside(ctx, url, home): Promise<{ root: HTMLElement; text: string } | { missing: string }>` and use it in both checks.
  - **A price** is a currency sign (`$ € £ ¥ ₹ ₩ ₽ ₺ zł kr`) or one of the codes `USD EUR GBP JPY CNY INR CAD AUD CHF BRL` beside a digit, with at most 2 characters between, or a digit followed by `円` or `元`.
  - **Selling:** a link of the home page whose path has the segment `cart`, `basket` or `checkout`.
- `error`, by throwing: a file that could not be read, when the verdict would otherwise rest on it being absent.

**Catalog text:**
  - `ai-catalog`: `Rollcall's own check warns when nothing on the home page or in llms.txt leads to the file, or when the file is only at another address.`
  - `personal-agent-protocol`: `Rollcall's own check warns when a required member is missing or the domain in the file is not the one that serves it.`
  - `a2a-agent-card`: `Rollcall's own check judges a site that has a card, or that names an A2A agent in its AI catalog or in poppy.json.`
  - `dns-aid`: `Rollcall's own check looks for SVCB records, or TXT records in their place, at _index._agents, _agents, _mcp._agents and _a2a._agents of each host in the config file.`
  - `pricing-page`: `Rollcall's own check follows the home page's link to prices, or tries /pricing and /plans, and looks for an amount with its currency in the text. A store without such a page gets a warning.`

**The `dns` key:** in `README.md`, the row becomes: a list of the host names whose DNS records `dns-aid` looks at; default, the host of `site`, and also without a leading `www.`; an entry that is no host name is an input error. Below "Requests", add that DNS questions go to the resolver of the machine, get 5 seconds for each of at most 2 servers, and include one for `cloudflare.com`, which shows whether the resolver passes on this kind of record. In `examples/rollcall.yml`, remove the two sentences that say the key has no effect.

- [ ] **Step 1: Write failing tests:** one case per filled cell. A site that answers every address with `{"ok":true}`, and one that answers with an HTML shell: `ai-catalog`, `personal-agent-protocol` fail, `a2a-agent-card` and `pricing-page` skip. DNS: a wildcard TXT with `v=spf1`; a wildcard SVCB; the resolver without HTTPS records gives `error`; a rejected lookup gives `error`; `www.a.test` with records at `a.test`; two hosts, one with records. Pricing: `Plans for the weekend` is no pricing link; `月額 1,200円` is a price; "Contact sales" alone warns; a 503 pricing page throws.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement and register the five checks,** with the catalog text, `scripts/unchecked-rules.txt`, `README.md` and the example.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check agent files, DNS records and pricing natively`.

---

### Task 4: The API and its description

**Files:**
- Create: `src/own/openapi.ts`, `src/own/api.ts`, `src/rules/api-catalog.ts`, `openapi-published.ts`, `openapi-detail.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: `test/own/openapi.test.ts`, `test/own/api.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `aiCatalog`, `poppy`, `poppyApis` (Task 3); `relLinks`, `pageLinks`, `mayAsk`, `perRun`, `Failed` (Task 1).
- Produces:

```ts
// src/own/openapi.ts
export interface Operation {
  method: string; path: string; id: string;             // id '' for none
  value: Record<string, unknown>;
  parameters: Array<Record<string, unknown>>;           // of the path and the operation, references followed
  responses: Array<{ status: string; value: Record<string, unknown> }>;
  open: boolean;                                        // may be called without signing in, as the document says
}
export interface OpenApi { url: string; root: Record<string, unknown>; servers: string[]; operations: Operation[] }
export function parseOpenApi(url: string, body: string): OpenApi | null;       // null: not an OpenAPI document
export function resolveRef(root: Record<string, unknown>, value: unknown): unknown;   // follows `#/` references, 10 at most

// src/own/api.ts
export interface ApiCatalog { url: string; type: string; apis: Array<{ address: string; descriptions: string[] }>; shaped: boolean }
export interface ApiSite {
  document: OpenApi | null;
  other: string | null;                                 // a named description that is there but was not read as OpenAPI, and why
  bases: Array<{ url: string; apart: boolean }>;        // addresses of the API, no closing slash
  sign: { strong: boolean; why: string } | null;        // what shows that the site has an API
  catalog: ApiCatalog | { none: string };
  failed: Failed;
}
export const apiSite: (ctx: SiteContext) => Promise<ApiSite>;
```

- **`parseOpenApi`** reads JSON, or YAML when the body is not JSON and has a line that starts with `openapi:` or `swagger:`. YAML over 1 MB throws `<url> is YAML larger than 1 MB, which is not read`, because the parser holds the thread. A document has `openapi` starting with `3.`, or `swagger` equal to `2.0`, and an object under `paths`, `webhooks` or `components`.
  - Operations are the methods `get`, `put`, `post`, `delete`, `patch`, `head`, `options`, `trace` and `query` under `paths`, the first 500. A parameter of the operation replaces one of the path with the same `name` and `in`.
  - `servers`: `servers[].url` with each `{variable}` replaced by its `default`, made absolute against the document's URL. For Swagger 2.0, from `schemes`, `host` and `basePath`. Without any, the origin of the document. A server that keeps a `{` is left out.
  - `open`: the operation's `security`, else the root's, is absent, is `[]`, or holds `{}`.
- **The document** is the first of these that parses:
  1. Addresses the site names, the first 5: `service-desc` of the API catalog, `rel="service-desc"` of the home page, entries of `aiCatalog` whose type holds `openapi`, `poppyApis` of type `openapi`, and links of the home page whose path ends in `openapi` or `swagger` with `.json`, `.yaml` or `.yml`.
  1. Guesses on the site: `/openapi.json`, `/openapi.yaml`, `/.well-known/openapi.json`, `/api/openapi.json`, `/v1/openapi.json`, `/docs/openapi.json`, `/swagger.json`, `/v3/api-docs`. They are asked only when no named address had a document.
- **`other`** is set when a named address answers 200 with a body that is neither HTML nor OpenAPI, or answers 401 or 403.
- **`sign`** is strong when there is a document, when the API catalog lists an API, or when an address of the first list was named. It is weak when only a link of the home page says so: its text, in lower case, is `api`, `api docs`, `api reference`, `api documentation`, `rest api`, `public api` or `developer api`, and it leads to the site's host or a subdomain. Otherwise `null`.
- **`failed`** is the first named file or address that could not be read. A guess that could not be read counts only when there is a sign: a site that answers 500 for `/v3/api-docs` has no API because of it.
- **`bases`**: first from the document, for each server that `mayAsk` allows, the server's address with the literal path segments that all its paths share, the last segment of a path left out. Then the API catalog's addresses. `apart` is true when the address has a path or another host than the site.
- **The API catalog** is `/.well-known/api-catalog`: an object with a `linkset` array. Each object in it gives one API per `item` link, and one for its `anchor` when it has `service-desc`, `service-doc`, `service-meta` or `status`. A relation's value is read as a list, one object, or a string. `api-catalog` links are not followed. `shaped` is false when a relation was not a list of objects with `href`.

All judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `api-catalog` | A linkset at the well-known address | It lists an API, with the type `application/linkset+json` | It lists one with another type, or is not `shaped`, or lists none. Or it is absent and the sign is weak | It is absent and the sign is strong | It is absent, and there is no sign |
| `openapi-published` | An OpenAPI document | `document` is there; the message gives its address and version | `other` is set, or the sign is weak | The sign is strong, and no document was found | No sign |
| `openapi-detail` | Each operation is described in full | Every operation is complete | At least half are | Fewer than half are; the message gives the count and the first gap | No document, or one without operations |

- **Complete operation:** a string `operationId`, a `description` or `summary` with text, a schema for every parameter (`schema`, `content`, or `type` in Swagger 2.0), and a schema for every response of status `2XX` except 204 and 205 (`content` with a `schema` in each media type, or `schema` in Swagger 2.0). An operation without a `2XX` or `default` response is not complete. A media type that is not JSON or XML needs no schema. A reference to another file counts as described, because the check does not read it.
- When `failed` is set, a `fail`, `warn` or `skip` that rests on absence becomes a throw of it.

**Catalog text:**
  - `api-catalog`: `Rollcall's own check judges a site that shows an API: an OpenAPI document, or a link to API documentation on the home page. Such a link alone gives a warning.`
  - `openapi-published`: `Rollcall's own check looks where the site's API catalog, home page and agent files point, then at common addresses such as /openapi.json. It reads JSON, and YAML up to 1 MB.`
  - `openapi-detail`: `A summary counts as a description. Rollcall's own check looks at the first 500 operations, fails when fewer than half are complete, and warns when only some are.`

- [ ] **Step 1: Write failing tests.** `openapi.test.ts`: OpenAPI 3.1 in JSON, 3.0 in YAML, Swagger 2.0; `security: []` over a root requirement; a server variable; a reference loop; a parameter by reference; a relative server; YAML over 1 MB; YAML that does not parse gives `null`. `api.test.ts`: every way to name a document; the order; a guess that answers 500 with and without a sign; `sign` for each source; `bases` for a server `/` with paths `/api/v1/a` and `/api/v1/b/{id}` (apart, `/api/v1`), for a server `/` with paths `/a` and `/b` (not apart), and for `http://localhost:3000` (none); the catalog example of RFC 9727 with a string relation. Each rule: one case per filled cell. A site that answers every address with an HTML shell, and one with `{"ok":true}`, skips all three.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the two helpers and the three checks, register them, and edit the catalog text and `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check the API catalog and the OpenAPI document natively`.

---

### Task 5: How the API answers

**Files:**
- Create: `src/own/api-calls.ts`, `src/rules/openapi-works.ts`, `api-errors.ts`, `api-rate-limits.ts`, `cors-policy.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: `test/own/api-calls.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `apiSite`, `Operation`, `OpenApi`, `resolveRef` (Task 4); `mayAsk`, `origin` (Task 1); `challengeOf` (`src/own/access.ts`).
- Produces, in `src/own/api-calls.ts`:

```ts
export function safeOperations(document: OpenApi): Operation[];                   // at most 3
export interface Called { operation: Operation; url: string; response: Fetched }
export const callApi: (ctx: SiteContext) => Promise<{ called: Called[]; failed: Failed }>;
export const missingCall: (ctx: SiteContext) => Promise<{ apart: boolean; response: Fetched } | null>;   // null without a base
```

**What is sent.** `GET` only, without a body or a credential:
1. **At most 3 documented operations,** in the order of the document. An operation is asked only when its method is `get`, its path has no `{`, no parameter is `required`, `open` is true, it is not `deprecated`, it documents a `2XX` or `default` response, and no word of its path or `operationId` is `logout`, `signout`, `delete`, `remove`, `cancel`, `reset`, `revoke`, `unsubscribe`, `confirm`, `verify`, `callback`, `trigger`, `run`, `start`, `stop`, `send`, `sync`, `export` or `download`. The address is the first of `servers` that `mayAsk` allows, with the path. `Accept` is the first documented media type of its success response, else `application/json`.
1. **One address that does not exist:** the first `apart` base, else the first base, with `/rollcall-no-such-address`. `Accept: application/problem+json, application/json`.
1. **For `cors-policy`,** the first operation that answered 2XX, else the missing address, once more with `Origin: https://rollcall.example`. This is apart from the other calls, because some servers refuse a request with an unknown origin.

`callApi` leaves out an operation that was rejected or answered 429, 500 or above, and sets `failed`.

All judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `openapi-works` | The safe operations | Every one asked matches | One or more differ or are broken, but not all are broken. Or each is refused with 401 or 403 | Every one that answered is broken | No document. Or it has no operation that is safe to call, which the message says |
| `api-errors` | The missing address | 400 to 499 with `application/problem+json`, or a JSON object that has `type`, `title` or `status` and `detail` | 400 to 499 with other JSON, plain text or no body. HTML with 403, with a challenge, with status 200, or from a base that is not `apart`. Any other status below 400 | 404, or another status from 400 to 499 except 403, with HTML, from a base that is `apart` | No base of an API |
| `api-rate-limits` | Every API response so far | One has both the quota and what remains | One has only one of the two. Or none has any, and no operation answered 2XX | An operation answered 2XX, and no response has any | No base of an API |
| `cors-policy` | The response to another origin | `Access-Control-Allow-Origin` is `*` or one origin, without the fault on the right | It is absent, is no single origin or `*`, or is `null` | It is `*`, or repeats the origin sent, with `Access-Control-Allow-Credentials: true` | No base of an API |

- **Broken:** 404, 405 or 410; HTML where the document promises none; JSON promised, and the body does not parse. **Differs:** a status that is not documented as itself, `2XX` or `default`; a media type that is not documented, with `application/json` and every `+json` as one; a top-level `type` that the value does not have; a missing member that the top level's `required` names. The schema is read at the top level only, with `resolveRef` and the members of `allOf`. `oneOf`, `anyOf` and an unknown keyword are taken as met, and so is `nullable` or a `type` list that holds `null`.
- **401 and 403** are neither: documents often leave the sign-in out. They are not counted, and give `warn` when nothing else answered.
- **Quota and remainder,** in any letter case: `RateLimit-Policy` with `q`, or `RateLimit-Limit`, `X-RateLimit-Limit`, `X-Rate-Limit-Limit`, or a member `limit` or `q` in `RateLimit`; and `RateLimit` with `a`, `r` or `remaining`, or `RateLimit-Remaining`, `X-RateLimit-Remaining`, `X-Rate-Limit-Remaining`. A suffix such as `-minute` on the `X-` forms counts.
- When every call of a check failed, it throws the first reason. When `apiSite` has `failed` and no base, it throws that instead of a `skip`.

**Catalog text:**
  - `openapi-works`: `Rollcall's own check sends at most 3 GET requests, only to operations that need no parameter and no sign-in and whose names do not suggest an effect. It compares the status, the media type and the outermost members of the answer. It fails when none works.`
  - `api-errors`: `Rollcall's own check asks the API for an address that does not exist. Other JSON than problem details gives a warning.`
  - `api-rate-limits`: `The headers of the IETF draft count, and so do the older forms with X-RateLimit. Rollcall's own check fails only when a successful response has none.`
  - `cors-policy`: `Rollcall's own check sends one request from another origin. Repeating that origin together with credentials counts as a wildcard. No header at all gives a warning.`

- [ ] **Step 1: Write failing tests.** `api-calls.test.ts`: each reason to leave an operation out; the fourth safe one is not asked; `asked` never holds a localhost address for a public site; every request is a `GET`. Each rule: one case per filled cell. Works: `application/hal+json` for a documented `application/json`; `$ref` to an object with a missing required member; an array for an object; one broken of two warns; one 503 beside a match passes. Errors: a base `/` whose missing address shows the website's 404 page warns. Rate limits: `RateLimit: "default";a=50;w=30` with `RateLimit-Policy: "default";q=100;w=60`; `RateLimit: limit=100, remaining=50, reset=5`; `X-RateLimit-Limit-Minute` with its `Remaining`. CORS: a server that repeats any origin without credentials passes.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helper and the four checks, register them, and edit the catalog text and `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check how the API answers natively`.

---

### Task 6: MCP servers and tasks

**Files:**
- Create: `src/own/mcp.ts`, `src/rules/mcp-server-responds.ts`, `mcp-server-card.ts`, `mcp-server-card-complete.ts`, `agent-task-access.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: `test/own/mcp.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `fetcher.post`, `PostOptions`, `perRun`, `mayAsk`, `pageLinks` (Task 1); `aiCatalog`, `poppy`, `poppyApis` (Task 3); `apiSite` (Task 4); `readLlmsTxt`, `markdownLinks`.
- Produces, in `src/own/mcp.ts`:

```ts
export interface McpCard { url: string; value: Record<string, unknown> }
export interface McpServer {
  endpoint: string | null;                              // null when its card names none that can be asked
  transport: 'http' | 'sse';
  from: string;                                         // where it was found, for messages
  card: McpCard | null;
  noCard: string | null;                                // why there is none, when card is null
}
export const mcpServers: (ctx: SiteContext) => Promise<{ servers: McpServer[]; failed: Failed }>;   // the first 3
export type McpAnswer =
  | { kind: 'tools'; count: number; version: string }
  | { kind: 'no-tools'; why: string }                   // the exchange worked, the list did not
  | { kind: 'sign-in'; challenge: string }              // WWW-Authenticate of the 401, '' for none
  | { kind: 'unclear'; why: string }
  | { kind: 'no-server'; why: string };
export const askMcp: (ctx: SiteContext, endpoint: string) => Promise<McpAnswer>;                    // kept per endpoint
```

**Finding servers,** each endpoint once, in this order:
1. Entries of `aiCatalog` of type `application/mcp-server-card+json`, with the card at `url` (asked with that type as `Accept`) or in `data`. An entry whose card cannot be read is a server without an endpoint, with `noCard` saying why.
1. A card at `/.well-known/mcp/server-card.json`, `/.well-known/mcp/server-card` or `/.well-known/mcp.json`; the first that is one.
1. `poppyApis` of type `mcp`.
1. Links of the home page and of `llms.txt`, on the site's host or a subdomain, whose last path segment is `mcp` or whose host starts with `mcp.`; the first 3. Such an address may be a web page. It is first asked with `GET`, `Accept: application/json, text/event-stream` and `body: false`. Only a status of 400, 401, 405 or 406, or the type `text/event-stream`, makes it a candidate, and only an `askMcp` of `tools`, `no-tools` or `sign-in` makes it a server.

For a server without a card from the last two, `<endpoint>/server-card` is asked.

- **A card** is an object whose `$schema` is a string that holds `server-card`, or one with a string `name` or `serverInfo.name` and one of `remotes`, `transport`, `url`, `endpoint` and `serverUrl`. The first form lets `mcp-server-card-complete` see a card without a name. Its endpoints are `remotes[].url` with `type`, or in the older forms `transport.endpoint`, `transport.url`, `endpoint`, `serverUrl` or `url`, made absolute. A `{variable}` takes its `default`; without one there is no endpoint to ask. `sse` is the type `sse`.

**What `askMcp` sends.** Each is a POST with `Accept: application/json, text/event-stream`, a numeric `id` and `clientInfo` `{ name: 'agentic-rollcall', version: ctx.version }`. Nothing else is ever sent, and no tool is called:
1. `server/discover`, as revision 2026-07-28 has it: `MCP-Protocol-Version: 2026-07-28`, `Mcp-Method: server/discover`, and `params._meta` with `io.modelcontextprotocol/protocolVersion`, `/clientInfo` and an empty `/clientCapabilities`.
1. When the result has a `supportedVersions` array with `2026-07-28`: `tools/list`, with the same headers and `_meta`. That ends it. When the array, or `data.supported` of an error `-32022`, has only versions from `2025-11-25` back, go on with the next item. When it has only versions this check does not know: `unclear`.
1. Otherwise the older exchange: `initialize` with `protocolVersion: '2025-11-25'`, empty `capabilities` and `clientInfo`; then the notification `notifications/initialized`; then `tools/list`. The last two carry `MCP-Protocol-Version` with the version from the answer, and `Mcp-Session-Id` when the server gave one. The session is left to end by itself: a `DELETE` would be a request that changes something.

- So one endpoint gets at most 5 POSTs. The first `tools/list` page is enough: `nextCursor` is not followed.
- **Reading an answer:** a JSON object, or the events of a stream. `ends` collects `data:` lines, and at an empty line parses them as one JSON value. It stops at the one with our `id`. Other messages are passed over.
- **The first request decides nothing by failing.** Older servers answer it with 400, 404 or 500, or hold the stream until the time limit. Only 401 (`sign-in`) and 429 (throws) end there; everything else, a rejection too, goes on to `initialize`.
- **`initialize`:** a result with a string `protocolVersion` goes on. 401 is `sign-in`. 429, 500 or above, and a rejection throw. 404, 405, 410, or a status of 200 with HTML is `no-server`. Everything else, such as 400, 403, another redirect or a JSON-RPC error, is `unclear`.
- **`tools/list`:** a `tools` array gives `tools` with its length. No `tools` in the server's capabilities, a JSON-RPC error or another status below 500 gives `no-tools`.

All judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `mcp-server-responds` | `askMcp` of each endpoint | Each that can be judged gives `tools` with 1 or more | One gives `no-tools`, `unclear`, a list of 0, or `sign-in` without a challenge. Or it is `sse`, the retired transport, which is not asked | One gives `no-server` | No server is advertised. Or each asks for sign-in with a challenge, so the list cannot be seen |
| `mcp-server-card` | A card for each server | Every server has a `card` | Some have | None has; the message says where it looked, or why a named card could not be read | No server |
| `mcp-server-card-complete` | What the cards say | Every card has every part | A card lacks its version or description, or does not say how to sign in to a server that asks for it | A card has no name, or no endpoint | No card |
| `agent-task-access` | A way to act | An MCP server, or a command-line tool; the message names it | Neither, but the site has an API with a strong `sign`, an `auth.md` file, or a `poppy.json` | | None of these |

- **Several servers:** the worst verdict counts, and the message names that endpoint. A `sign-in` with a challenge is left out when another server can be judged.
- **How to sign in** is judged only when `askMcp` gave `sign-in`. The card says it with `headers` or `variables` of the remote, or with `authentication`, `auth` or `securitySchemes`. A challenge with `resource_metadata` also says it, because a client follows that. When `askMcp` throws, this part is not judged.
- **What it can do** is the `description`. The final form of the card leaves tools and capabilities out on purpose, so their absence is no gap.
- **A command-line tool:** the text of the home page or of `llms.txt` has a command: `npx`, `pnpm dlx`, `bunx`, `uvx` or `pipx run` and a word; `npm install` or `npm i` with `-g` or `--global`; `brew`, `winget`, `cargo`, `go`, `pipx` or `uv tool` with `install` and a word; `curl` or `wget` with a pipe to `sh` or `bash` within 200 characters. Or a link of the home page or `llms.txt` has the word `CLI` or `command-line` in its text. Use the finder of `sdk-or-cli` (#47) where it covers a form.
- `agent-task-access` has no `fail`: the tool may be described on a page the check does not read.
- `auth.md` is asked here as a plain file: 200, text, not HTML and not empty.
- When `failed` is set, a `fail`, `warn` or `skip` that rests on absence becomes a throw of it.

**Catalog text:**
  - `mcp-server-responds`: `Rollcall's own check sends only the messages that open a connection and the request for the list of tools, in the current form of the protocol and then in the older one. It calls no tool. A server that asks for sign-in is not judged.`
  - `mcp-server-card`: `Rollcall's own check looks for cards in the AI catalog, under /.well-known/mcp and at /server-card below the endpoint.`
  - `mcp-server-card-complete`: `The card's description says what the server can do. Rollcall's own check asks for sign-in details only when the server turns away a caller without them.`
  - `agent-task-access`: `Rollcall's own check looks for an MCP server, and for a command-line tool in the home page and llms.txt. A site that has only an API gets a warning.`

- [ ] **Step 1: Write failing tests.** `mcp.test.ts`, with a canned server for each generation that records every method it was sent: a current server in JSON and one in a stream; an older server that answers the first request with 400, one with 500, one that never ends its stream; a server that speaks both; `-32022` with older versions and with unknown ones; an event over two `data:` lines; a session id that is sent back; 401 with and without a challenge. The recorded methods are only the four allowed. A linked `/mcp` that is an HTML page gets no POST and is no server; a card on another host; a card whose endpoint is `http://localhost:3000`, on a public site; an entry whose card is 404. Each rule: one case per filled cell. A site that answers every address with an HTML shell, and one with `{"ok":true}`, skips the three `mcp-*` rules.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helper and the four checks, register them, and edit the catalog text and `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check MCP servers and their cards natively`.

---

### Task 7: Sign-in for agents

**Files:**
- Create: `src/own/oauth.ts`, `src/rules/oauth-server-metadata.ts`, `oauth-protected-resource.ts`, `oauth-chain-complete.ts`, `auth-md.ts`
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: `test/own/oauth.test.ts`, one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: `readJsonObject`, `perRun`, `mayAsk`, `Failed` (Task 1); `apiSite` (Task 4); `mcpServers`, `askMcp` (Task 6).
- Produces, in `src/own/oauth.ts`:

```ts
export function metadataUrls(issuer: string): string[];            // RFC 8414 and OpenID Connect, in the order a client tries
export type ServerMetadata = { url: string; value: Record<string, unknown> } | { none: string };
export const serverMetadata: (ctx: SiteContext, issuer: string) => Promise<ServerMetadata>;   // kept per issuer
export interface Resource { address: string; why: string }         // an address that agents call and that needs a token
export interface ResourceDocument { url: string; asked: string; value: Record<string, unknown> }   // asked: the address it was looked up for
export const signIn: (ctx: SiteContext) => Promise<{
  resources: Resource[]; documents: ResourceDocument[];
  issuers: Array<{ issuer: string; own: boolean; from: string }>;  // the first 3
  failed: Failed;
}>;
export const ownHost: (ctx: SiteContext, url: URL) => boolean;     // the site's hostname without `www.`, or a subdomain of it
```

- **`metadataUrls`:** without a path, `/.well-known/oauth-authorization-server`, then `/.well-known/openid-configuration`. With a path, the first two with the path behind them, then the path followed by `/.well-known/openid-configuration`. A closing slash of the issuer is dropped first.
- **Metadata** needs a string `issuer`; a resource document needs a string `resource` or an `authorization_servers` array. Anything else is `none`.
- **`resources`:** each endpoint of `mcpServers` whose `askMcp` gave `sign-in`; and the first base of `apiSite` when an operation is not `open` and the document has a security scheme of type `oauth2` or `openIdConnect`. A sign-in form on a page is no sign, because it says nothing of tokens.
- **`documents`:** for the site itself and for each resource on an own host: the address in the `resource_metadata` of the challenge, else `/.well-known/oauth-protected-resource` with the path of the address behind it, else that file at the root of its origin. The first that is one counts, for each address.
- **`issuers`:** `authorization_servers` of the documents; then the origins of `authorizationUrl` and `tokenUrl`, and the issuer of `openIdConnectUrl`, from the OpenAPI document's security schemes. `own` is `ownHost`. Those that `mayAsk` refuses are left out.

All judge the site.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `oauth-server-metadata` | Metadata at the site, and at each own issuer | It is there, with its required members, and `issuer` is the address it was asked for | It is there, but lacks a member, or names another issuer | An own issuer has none, and neither has the site | None at the site, and no own issuer is named |
| `oauth-protected-resource` | A document for the site and each resource | Each document's `resource` is the address that agents call | It is another address on the same origin. Or a resource has no document of its own, and another has | A document names another origin or has no `resource`. Or there is a resource, and no document at all | No document, and no resource |
| `oauth-chain-complete` | The metadata of the first 3 issuers | Every part below, for each | A server lacks S256 or scopes | A server has no metadata, no `token_endpoint`, or no `authorization_endpoint` that it needs | The site names no authorization server |
| `auth-md` | `/auth.md`, or the address in `agent_auth.skill` of the site's own metadata | Text that tells how to register | Text that has none of the words below | No such file | |

- **Required members** of the metadata (RFC 8414): `issuer`, `response_types_supported`, `token_endpoint` and `authorization_endpoint`. The last two only as the grant types need them: without `grant_types_supported`, both; `authorization_endpoint` only when the list has `authorization_code` or `implicit`; `token_endpoint` unless `implicit` is the only one. `response_types_supported` is asked for under the same condition as `authorization_endpoint`.
- **Same address:** scheme, host, port, path and query are equal. One closing slash more or less is no difference, though the standard compares exactly: libraries differ here, and clients accept it.
- **The address that agents call** is what the document was looked up for: the origin for the site itself. For the document at the root of an origin, any resource or MCP endpoint on that origin is right too, because MCP lets a client fall back to the root.
- **The parts of a complete chain:** `issuer` equals the one asked for, else `warn`; the endpoints as above; `S256` in `code_challenge_methods_supported` when the authorization code grant is offered; `scopes_supported` with an entry in the metadata or in the resource document. S256 is a `warn` because large providers support it and leave it out of their metadata.
- **`auth-md`:** the reply is 200, not HTML and not JSON, and not empty. The words, in any letter case: `register`, `registration`, `sign up`, `signup`, `agent_auth`, `api key`, `access token`, `claim`. The message says whether `agent_auth` metadata goes with the file; its absence is no warning, since the description accepts the file alone.
- When `failed` is set, a `fail`, `warn` or `skip` that rests on absence becomes a throw of it.

**Catalog text:**
  - `oauth-server-metadata`: `Rollcall's own check judges a site that serves such metadata, or that names an authorization server on its own domain in its resource document or OpenAPI document.`
  - `oauth-protected-resource`: `Rollcall's own check judges a site that serves the document, or whose MCP server or documented API asks for a token.`
  - `oauth-chain-complete`: `Rollcall's own check fails when a named server has no metadata or lacks an endpoint, and warns when only S256 or the scopes are missing.`
  - `auth-md`: `Rollcall's own check warns when the file says nothing about registration.`

- [ ] **Step 1: Write failing tests.** `oauth.test.ts`: `metadataUrls` for both forms; each source of `resources`, `documents` and `issuers`; an issuer at `http://10.0.0.1` on a public site is not asked. Each rule: one case per filled cell. Metadata of a server with only `client_credentials` needs no authorization endpoint and no S256. `https://a.test` and `https://a.test/` are the same address; `http://a.test` is not. A document at the root that names `https://a.test/mcp`, an advertised endpoint, passes. A site with only a login page skips the three `oauth-*` rules. A site that answers every address with an HTML shell, or with `{"ok":true}`, skips them and fails `auth-md`. A 503 at the resource document throws.
- [ ] **Step 2: Run them.** Expected: fail.
- [ ] **Step 3: Implement** the helper and the four checks, register them, and edit the catalog text and `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `feat: check OAuth metadata and auth.md natively`.

---

### Task 8: The catalog canary runs the own scanner too

**Files:**
- Modify: `.github/workflows/catalog-canary.yml`, `scripts/canary-report.mts`, `docs/build-code-release.md`, `CLAUDE.md` (the paragraph on the canary)
- Test: `scripts/canary-report.test.mts`

**Interfaces:**
- Consumes: `Report`, `Cell`, `ScannerId` (`src/types.ts`); `tableRow`, `table`, `shorten` (in the script).
- Produces, in `scripts/canary-report.mts`:

```ts
export interface Difference {
  ruleId: string; own: Cell;
  others: Array<{ scanner: ScannerId; cell: Cell }>;       // only those with another verdict
}
export function differences(report: Report): Difference[];
export function differencesSummary(report: Report): string;   // markdown for the job summary, never empty
```

- **A difference** is a rule whose `rollcall` cell has the status `pass`, `warn` or `fail`, and for which another scanner's cell has one of those three and not the same one. `skip`, `error`, an empty cell and an unavailable scanner are no verdict. The order is that of the report's rows.
- **It is information only.** `canaryIssueBody` still returns `null` without drift, whatever the differences are. `catalogDrift` and `reportDrift` do not change: they read only the scanners that the catalog maps.
- **In the issue,** when there is drift, a last section `Where the own scanner differs` follows the two tables, after the sentence `For information: two readings of one standard can differ, and nothing here has to be fixed.` Its columns are `Rule`, `rollcall`, `Other scanners` and `What rollcall found`. `Other scanners` holds `<id>: <status>`, joined by `, `. The message goes through `shorten` and `tableRow`, so no scanner text can name a user or break the table.
- **The size cap** counts these rows as the last ones, so they are dropped first and drift rows are kept. The sentence about rows left out counts them.
- **In the job summary,** `node scripts/canary-report.mts --differences <report.json>` prints `differencesSummary`: the heading, the sentence and the table, or `The own scanner gave no verdict that differs from another scanner's.` When `rollcall` was unavailable, it says so with the reason. It cuts at the same cap. Without the flag, the command line is as before.

**The workflow:**
- `scanners: isitagentready,isagentready,afdocs,rollcall`: a mixed run. The four run at the same time, so 60 minutes stay enough.
- A new step after "Compare the report with the catalog", named `📊  List where the own scanner differs`, with the same `if`, `REPORT` through `env`, and `continue-on-error: true`, so that it can never fail the job. It runs `node scripts/canary-report.mts --differences "$REPORT" >> "$GITHUB_STEP_SUMMARY"`.
- The comment at the top says that the own scanner runs beside the three and that its differences go to the job summary, and into the issue only when there is drift.
- No `uses:` changes, so `actions.lock` stays as it is. No expression goes into a `run:` line, and no permission is added.

- [ ] **Step 1: Write failing tests** in `canary-report.test.mts`. `reportWith` gains an optional list of own results, given as a run of `rollcall`. Cases: `pass` against `fail` is a difference; `warn` against `pass` is one; the same verdict, `skip`, `error` and an empty cell are none; differences without drift give `null` and print nothing; with drift, the section is last and holds the row; `@octocat` and `|` in a message of `rollcall` are made harmless; with 400 drift rows and differences, a difference is dropped before a drift row; the command line with `--differences` for a report with some, with none, and with `rollcall` unavailable.
- [ ] **Step 2: Run `npm run test:scripts`.** Expected: the new tests fail.
- [ ] **Step 3: Implement,** then edit the workflow, the paragraph in `CLAUDE.md` ("with all three scanners and the own scanner") and **Fix catalog drift** in `docs/build-code-release.md`.
- [ ] **Step 4: Run `npm run typecheck:scripts && npm run test:scripts && npm run lint:workflows && npm run lint:workflows:security`.** Expected: pass, and `git status` shows no change to `actions.lock`. When `zizmor` is not installed on the machine, say so in the report: CI runs it.
- [ ] **Step 5: Commit** `ci: show where the own scanner differs in the catalog canary`.

---

### Task 9: Documentation and full verification

**Files:**
- Modify: `README.md`, `docs/catalog.md`, `test/catalog.test.ts`, `site/` only where `site/test/facts.test.ts` asks for it

- [ ] **Step 1: Add a test to `test/catalog.test.ts`,** beside the one for `content`: every rule of the profile `app` whose `reach` is `local` or `public` is a key of `CHECKS`. Expected: it passes with the work of #47 below this branch. If it fails, the missing ids are ones that `app` shares with `docs`: report them, and do not weaken the test.
- [ ] **Step 2: Update `README.md`,** only what a caller sees change:
  - In the table of where each scanner sends requests, and in the paragraph on keeping a scan local: `rollcall` also asks addresses that the site's own files name, also on other hosts: agent cards, API descriptions, the API's servers, MCP servers and authorization servers. For a public site it never asks a private or local address that such a file names. DNS questions go to the resolver of the machine.
  - "Requests": the scanner sends `GET` requests, except to an MCP server that the site advertises, which gets the messages that open a connection and the request for its list of tools. It calls no tool. It calls a few read operations of a documented API that need no parameter and no sign-in, and one address of the API that does not exist. One of these calls carries an `Origin` header.
  - "What can be checked where": a rule for sites with an API, an MCP server or an OAuth server is skipped when the site shows no sign of one.
  - The preview note stays when another profile still has rules without a check. Say that the `app` profile has none left.
  - Search the file for `No check reads DNS`: Task 3 removed it.
- [ ] **Step 3: Read `docs/catalog.md`.** No `reach` changed, so the section on hosted rules stays. Change it only where a sentence is no longer true.
- [ ] **Step 4: Run everything:** `npm run typecheck && npm run test:coverage && npm run typecheck:scripts && npm run test:scripts && npm run lint:workflows && npm run build && git status --short`. From `site/`: `npm run typecheck && npm test`. Expected: all pass at 100% coverage, and nothing uncommitted under `dist/`.
- [ ] **Step 5: Run it for real.** Start `node scripts/serve-fixture-site.mts &`, then `npx -y node@24 dist/cli.js scan http://localhost:8787/ --scanners rollcall --profile app --output-dir <scratch folder>/own`. Read `scorecard.md` as the owner of that site would: no rule is under "not checked yet", `dns-aid`, `api-rate-limits` and `cors-policy` are under "needs the public site", the rules for sites with an API, MCP or OAuth are skipped with a clear reason, and each `fail` is true of the fixture. Stop the server by its process id.
- [ ] **Step 6: Run it once against the project's own site,** `https://agentic-rollcall.andrewconnell.com/`, with `--profile app`. For each `fail`, open the file by hand and confirm it. A `dns-aid` error that names the resolver is right on a machine whose resolver passes on no such records. A wrong verdict is a bug in the check: fix it, with a test, in a commit of its own.
- [ ] **Step 7: Commit** `docs: describe the checks of the app profile`.
