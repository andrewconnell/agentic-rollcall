# Ecommerce profile checks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the agent-payment rules, which only the `ecommerce` profile has, a check each in the own scanner: `acp`, `ucp`, `ap2`, `x402`, `mpp` and `agent-checkout`.

**Architecture:** One module per rule in `src/rules/`, under the rule's id. Two new helpers in `src/own/` hold what several of them read: `commerce.ts` (the published JSON files, and whether the site is a store) and `charges.ts` (402 answers and the payment terms in `/openapi.json`). The engine and the fetcher do not change. Every request is a GET without a payment.

**Tech Stack:** TypeScript (erasable syntax, `strict`), Node 24, Vitest with the 100% coverage gate, `node-html-parser`, esbuild bundles in `dist/`. No new dependency.

**Spec:** [`docs/specs/issue-044-20261230-own-scanner-design.md`](../../specs/issue-044-20261230-own-scanner-design.md). This plan is the `ecommerce` part of step 2 of its "Steps" ([#49](https://github.com/andrewconnell/agentic-rollcall/issues/49), epic [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)). It is saved as `docs/superpowers/plans/issue-049-20261231-ecommerce-checks.md`.

## Global Constraints

- Never open or copy from `github.com/isagentready/isagentready`. A check follows the standards in its rule's `references` and the rule's own `description`. Code, messages and descriptions are our own words, with no run of four or more words shared with a scanner's text.
- The rule's `description` in `catalog/rules.json` is what a site owner is held to. Each task edits the descriptions it lists under "Catalog text". Code, table and description must agree. No other field of a rule changes: `references` is printed in aggregate mode.
- A false `fail` is worse than a false `pass`. When the check cannot tell, the verdict is `warn`, `pass` or `skip`, as the tables say.
- **Read only.** A check sends GET requests only. It never sends a payment header (`X-PAYMENT`, `PAYMENT-SIGNATURE`, `Authorization`), never submits a form, never sends a POST, and never requests an address of a cart, a checkout or a protocol's `endpoint` or `api_base_url`.
- A rejected request, status 429, status 500 or above, or a file over 5 MB gives `error`, by throwing, unless other evidence already decides the verdict as the tables say.
- Requests go only through `ctx.fetcher`. Its limits stay: 4 at once, 100 ms between requests to one host, 20 seconds, 5 MB, 10 redirects.
- Every walk over a page or a JSON value is iterative and linear in its size. No regular expression may backtrack over a hostile body.
- `any` only with a `// reason:` comment. Parsed JSON is `unknown` and is narrowed with `isObject` from `src/adapters/shared.ts`.
- Relative imports name the `.ts` file. `npm run test:coverage` stays at 100%.
- Register each check in `CHECKS` in `src/rules/index.ts`, and remove its id from `scripts/unchecked-rules.txt`. All six judge the site, so none goes in the list of `test/rules/page-checks.test.ts`.
- The default of `scanners` and `schemaVersion: 1` do not change. Snapshots in `test/render/__snapshots__/` may change only where they print a description that a task edits. After `npx vitest run -u`, read that diff.
- `README.md` lists no thresholds or counts of rules. Thresholds are in the descriptions.
- After any change under `src/` or `catalog/`: `npm run build`, and commit `dist/` with it.
- Commit messages are Conventional Commits with the footer `related #49`. Ordered lists in markdown use `1.` for every item.
- Work is committed on the branch that is checked out for issue #49.
- Out of scope: the other rules of the `ecommerce` profile, which it shares with `app` and which other plans cover; the parallel plan for #48 (this one uses neither its POST nor its DNS lookup); fix prompts; add-ons.

## Review Focus

- **A site that is no store,** such as a blog that reviews products with `Product` markup and links to another shop's cart, or a software company with `Offer` markup on its pricing page. Neither may fail `acp` or `ucp`. (Tasks 1 and 2)
- **A site that answers 200 with one HTML shell, or one JSON body, for every address.** No profile, card, discovery document or price may be found in it. (Tasks 1 and 2)
- **The UCP profiles of real stores,** whose shape changed between versions: `capabilities` was a list of `{ name }` in `2026-01-11` and is an object keyed by name since `2026-01-23`. `services` changed from an object per service to a list per service. Both pass. (Tasks 1 and 2)
- **A 402 that is not about paying per request:** a host that switched off an unpaid site, or an API that answers 402 when a card is declined. It never fails `x402` or `mpp`. (Task 2)
- **The two versions of x402:** version 1 puts its terms in the JSON body, version 2 in the base64 header `PAYMENT-REQUIRED` with a body that may be `{}`. And the shapes of `x-payment-info`: `offers[]`, one flat offer, and `price` with `protocols[]`. All are read. (Tasks 1 and 2)

## Sources

What was read for this plan, on 2026-12-31. All six `references` answered.

| Protocol | Governing text | What it says about discovery |
| --- | --- | --- |
| ACP | `rfcs/rfc.discovery.md` and `spec/2026-04-17/json-schema/schema.agentic_checkout.json` in `agentic-commerce-protocol/agentic-commerce-protocol` | `GET /.well-known/acp.json`, no authentication. Required: `protocol` (`name` is `acp`, `version` is a date, `supported_versions`), `api_base_url`, `transports`, `capabilities.services`. A 404 means that the seller does not support ACP. |
| UCP | `docs/specification/overview` in `Universal-Commerce-Protocol/ucp`, and the published versions `2026-01-11`, `2026-01-23` and `2026-04-08` on `ucp.dev` | `GET /.well-known/ucp`: a JSON object with `ucp`, which holds `version` and `services`. The address must not redirect. |
| x402 | `specs/transports-v1/http.md`, `specs/transports-v2/http.md` in `coinbase/x402` | No discovery file on the site. The answer 402 itself holds the terms: `x402Version` and `accepts`. |
| MPP | `specs/extensions/draft-payment-discovery-01.md` and `specs/core/draft-httpauth-payment-01.md` in `tempoxyz/mpp-specs` | `GET /openapi.json`, with `x-payment-info` and a `402` response on each paid operation. At run time: 402 with `WWW-Authenticate: Payment`. |
| MPP and x402 | `docs/SPECIFICATION.md` of the npm package `@agentcash/discovery` (MIT) | The same `x-payment-info` key in another shape: `price` and `protocols: [{ "x402": {} }, { "mpp": { … } }]`. |
| AP2 | `docs/a2a-extension.md` at tag `v0.1.0`, and the sample agent cards on `main`, in `google-agentic-commerce/AP2` | An entry in `capabilities.extensions` of the agent card. The URI is `https://github.com/google-agentic-commerce/ap2/tree/v0.1` in the text and `https://github.com/google-agentic-commerce/ap2/v1` in the samples. The current AP2 documentation no longer has the page and points to UCP, whose capability is `dev.ucp.common.payment.ap2_mandate`. |

---

## File structure

| File | Responsibility |
| --- | --- |
| `src/own/commerce.ts` | Published JSON files, the readers of ACP, UCP and the agent card, and the signs of a store |
| `src/own/charges.ts` | 402 answers, and the paid operations of `/openapi.json` |
| `src/rules/<rule-id>.ts` | One check per rule |
| `catalog/rules.json` | What each check judges and its limits, in the descriptions |
| `test/own/*`, `test/rules/*` | Tests, mirroring `src/` |

---

### Task 1: Helpers for stores and payments

**Files:**
- Create: `src/own/commerce.ts`, `src/own/charges.ts`
- Test: `test/own/commerce.test.ts`, `test/own/charges.test.ts`

**Interfaces:**
- Consumes: `readFile`, `readJson`, `isHtml`, `typeOf`, `parseHtml`, `elements`, `tagOf`, `visibleText`, `oneLine`, `requireAnswer`, `reasonOf` (`src/own/check.ts`); `readJsonLd`, `microdataTypes` (`src/own/json-ld.ts`); `pageKind` (`src/own/page-kind.ts`); `sameHostname` (`src/own/access.ts`); `isObject` (`src/adapters/shared.ts`).
- Produces, in `src/own/commerce.ts`:

```ts
/** The JSON object of a well-known file, or why there is none. */
export type Published =
  | { url: string; response: Fetched; json: Record<string, unknown> }
  | { url: string; none: string; unsure: boolean };   // unsure: something may be there that could not be read
export async function publishedJson(
  ctx: SiteContext, path: string, isKind: (json: Record<string, unknown>) => boolean,
): Promise<Published>;

export const readAcp: (ctx: SiteContext) => Promise<Published>;        // /.well-known/acp.json
export const readUcp: (ctx: SiteContext) => Promise<Published>;        // /.well-known/ucp
export async function readAgentCard(ctx: SiteContext): Promise<Published>;

export function acpServices(json: Record<string, unknown>): string[];       // `capabilities.services`, strings only
export function ucpCapabilities(json: Record<string, unknown>): string[];   // the names, from an object or a list
export type Ap2 = { uri: string; roles: string[] | null };
export function ap2Extension(card: Record<string, unknown>): Ap2 | null;
export const hasAp2Mandate: (ucp: Record<string, unknown>) => boolean;

/** Whether a URL is http(s) on the site's host, with or without `www.`, or on a subdomain of it. */
export function onSite(url: URL, site: string): boolean;

/** Why the site is a store, or null. Worked out once for a run. Throws when no page could be read. */
export function storeSigns(ctx: SiteContext): Promise<string | null>;
export const NO_STORE: string;   // the reason of a skip
```

- Produces, in `src/own/charges.ts`:

```ts
export interface Paywall { url: string; x402: 'terms' | 'incomplete' | null; mpp: boolean }   // one answer 402
export interface PaidOperation {
  name: string;                                          // `GET /reports`
  priced: boolean;                                       // has an `x-payment-info` object
  protocols: { x402: boolean; mpp: 'complete' | 'incomplete' | null };
  fault: string | null;                                  // what an incomplete MPP offer lacks
  declares402: boolean;                                  // `responses` has a `402`
  answer: Paywall | number | null;                       // to a GET; the status when not 402; null when not asked or not answered
}
export interface Charges {
  paywalls: Paywall[];                                   // of pages and of operations
  document: { url: string; none: string | null; unsure: boolean };   // /openapi.json, as in Published
  operations: PaidOperation[];                           // those that are priced or declare a 402
  unread: string | null;                                 // the first reason why something was not read
}
export function paywallOf(response: Fetched): Paywall | null;   // null when the status is not 402
/** Worked out once for a run. Never throws. */
export function readCharges(ctx: SiteContext): Promise<Charges>;
export const MOST_ASKED = 5;
```

`storeSigns` and `readCharges` keep their promise in a `WeakMap` keyed by the `SiteContext`, since several checks ask for them.

**Published files**

- `publishedJson` calls `readFile`, so 429, 5xx and a file over 5 MB throw. Otherwise it gives the JSON when the status is 200, the body is not HTML, parses to an object, and `isKind` accepts it. Else `none` is, in this order: `answered <status>`; `is HTML, not a JSON file`; `is not valid JSON`; `is JSON, but not of this kind`.
- `unsure` is `true` for 401 and 403, whatever the body, and for a 200 body that does not parse, is not HTML and starts with `{`. Some servers refuse every address that starts with a dot, so a 403 does not show absence.
- **ACP** (`isKind`): `protocol` is an object whose `name` is `acp` in any letter case, or `api_base_url` is a string and `capabilities` is an object.
- **UCP:** `ucp` is an object with a `version` or a `services` key.
- **Agent card:** `name` is a string, and `skills` is a list or `capabilities` is an object. `readAgentCard` asks `/.well-known/agent-card.json`. When that gives no card, it asks the older path `/.well-known/agent.json`. When neither is a card, it returns the first result.
- `ucpCapabilities` reads `ucp.capabilities`: the keys of an object, or the string `name` of each entry of a list. Anything else gives `[]`.
- `hasAp2Mandate` is true when a capability's last dotted segment is `ap2_mandate`. The namespace before it changed between versions.
- `ap2Extension` reads `capabilities.extensions`, a list. An entry is an object with a string `uri`, or a string itself. It is AP2 when the URI is on `github.com` with a path that is, or starts with, `/google-agentic-commerce/ap2` followed by `/` or the end, in any letter case; or on `ap2-protocol.org`. `roles` holds the strings of `params.roles`, and is `null` when that is not a list.

**The signs of a store**

- A site is a store when its pages show both of these, on one page or on two. One alone never decides.
  - **A product with an offer.** One of: a JSON-LD entity of type `Product`, `ProductGroup`, `ProductModel` or `IndividualProduct` that has `offers` or `hasVariant`; microdata with one of those types and `Offer` or `AggregateOffer` on the same page; `pageKind(page)` is `product`. `SoftwareApplication` and `Service` do not count: they are what a software company puts on its pricing page.
  - **A cart of its own.** One of:
    - A `<form>` whose `action` is `onSite`, and whose path has the segment `cart`, `basket` or `cart.php`.
    - Any element with `name="add-to-cart"`.
    - An `<a href>` that is `onSite`, whose path has at most 3 segments and whose last one, in lower case and without `.html`, `.htm`, `.php` or `.aspx`, is `cart`, `basket`, `bag`, `checkout`, `warenkorb`, `panier`, `carrito`, `cesta`, `carrello`, `winkelwagen` or `carrinho`.
    - A `<button>` whose text by `oneLine`, in lower case, equals `add to cart`, `add to bag`, `add to basket`, `in den warenkorb`, `ajouter au panier`, `añadir al carrito`, `aggiungi al carrello`, `in winkelwagen`, `adicionar ao carrinho`, `カートに入れる`, `加入购物车` or `加入購物車`.
- URLs in a page resolve against the page's `finalUrl`. One that does not parse is ignored. A link to a cart on another site does not count: a site that earns commissions has those.
- Elements that are `hidden` count here, because themes keep the cart in a closed drawer. `elements` leaves out `<template>` and `<noscript>`, which is fine.
- **Which pages:** the home page, then at most 50 of `ctx.pages`: all of them up to 50, else those at the indexes `Math.floor(i * pages.length / 50)`. They are read one after another until both signs are found, with a turn of the event loop (`setImmediate` of `node:timers/promises`) after each, because parsing keeps the thread busy.
- A page is read when it answers 200 with HTML by `isHtml`, is not truncated, and its `finalUrl` is `onSite`. Others are passed over. When no page was read and at least one request was rejected or answered 429 or 5xx, it throws the first such reason. When no page was read for other reasons, the result is `null`.
- The result names both signs and their pages, such as `a product with an offer on <url>, a cart on <url>`.
- `NO_STORE` is `no sign of a store: that takes a product with an offer and a cart on the scanned pages`.

**Charges**

- `paywallOf` reads a response with status 402:
  - **x402:** the header `payment-required`, decoded from base64 and parsed as JSON, else the body as JSON. It is x402 when it is an object with an `x402Version` that is a number. `terms` when `accepts` is a list in which one entry or more has string `scheme`, `network` and `payTo`, and an `amount` or `maxAmountRequired`. Otherwise `incomplete`. A header that does not decode to JSON is `incomplete` when the body has no terms either.
  - **MPP:** `www-authenticate` has the scheme `Payment`, in any letter case, at the start or after a comma, followed by a space and a parameter. A server may send several challenges, which `Headers` joins with commas.
  - Both can be there. A 402 with neither has `x402: null, mpp: false`.
- `readCharges` asks for the home page and every one of `ctx.pages` with the plain variant. The page checks ask for the same addresses, so this adds no request in a normal run. It ignores an answer that is not 402. A response from a `finalUrl` that is not `onSite` is passed over.
- It then reads `/openapi.json` with `publishedJson`, where `isKind` asks for an object `paths` and a string `openapi` or `swagger`. Only this path: the MPP draft fixes it.
- **Operations:** for each path item that is an object, each of `get`, `put`, `post`, `delete`, `options`, `head`, `patch` that is an object. A `$ref` in place of a path item or an operation is not followed.
- **`x-payment-info`** is read in three shapes:
  - A list `offers` of objects, or the object itself when it has `intent`, `method` or `amount`. This is MPP. An offer is complete when `intent` and `method` are strings with text, and `amount` is `null` or a string of digits without a leading zero (`"0"` is allowed). One complete offer makes `mpp` `complete`.
  - A list `protocols`, whose entries are strings or objects keyed by the protocol. `x402` sets `x402`. `mpp` is `complete` when its object has string `method` and `intent` and the operation's `price` is an object with an `amount` or with `mode` `dynamic`. Otherwise it is `incomplete`.
  - Any other object: `mpp` is `incomplete`, unless a `protocols` list names other protocols only, which makes it `null`.
  - `fault` names the first missing part, such as `an offer has no method`.
- **Asking an operation.** Up to `MOST_ASKED` (5) operations are asked with a plain GET, in the order of the document and first those that are `priced`. Each must be a `get`; have no `{` in its path; and have no required parameter, nor a parameter given by `$ref`, at the path item or at the operation. Its URL is the path added to the first `servers` entry of the operation, else of the path item, else of the document, else the root of the document's URL. The server URL resolves against the document's URL. It is not asked when that URL has a `{`, does not parse or is not `onSite`. So a document that names the production host is not followed from a local build.
- An unpaid GET costs nothing: a server that charges answers 402. An operation that is neither priced nor declares a 402 is never asked.
- `unread` is set by the first of: `/openapi.json` that throws, an asked operation that is rejected or answers 429 or 5xx, or the home page and all pages that cannot be read. A single page that cannot be read does not set it.

- [ ] **Step 1: Write failing tests.**
  - `commerce.test.ts`: `publishedJson` for each `none` and each `unsure`, a byte order mark, one JSON body for every address (`{"message":"ok"}`), a list at the root. `readAgentCard` asks the older path only when it must. `ucpCapabilities` in both shapes and on a string. `ap2Extension` with each URI above, with `AP2` in capitals, with a string entry, with `https://github.com/google-agentic-commerce/ap2-tools` (none) and with `https://example.com/ap2` (none). `onSite` for `www.`, a subdomain, `evil-a.test` against `a.test`, and `mailto:`.
  - `storeSigns`: each product sign with each cart sign, at least once; the two signs on two pages; the product alone; the cart alone; a review blog with `Product`, `offers` and a cart link to another host; a pricing page with `SoftwareApplication`, `Offer` and `/checkout`; `/docs/api/v2/checkout` (four segments, no cart); a cart in a hidden drawer; 51 pages of which the last holds a sign, and which indexes are asked; every page 503 (throws); every page a PDF (`null`); two calls with one context parse once.
  - `charges.test.ts`: `paywallOf` for x402 version 1 in the body, version 2 in the header with the body `{}`, `accepts: []`, a header that is not base64 JSON, `Bearer realm="a", Payment id="b"`, `Payment` without a parameter, a bare 402 with HTML. Each shape of `x-payment-info`, with `amount` as `"0.02"`, `"007"`, `null` and missing in the first shape. Which operations are asked: a POST, a path with `{id}`, a required query parameter, a `$ref` parameter, a server on another host, a relative server, a server with a variable, a sixth operation. No request has a payment header, and every one is a GET. Each source of `unread`. A document of 100,000 operations is read in linear time.
- [ ] **Step 2: Run `npx vitest run test/own`.** Expected: the new tests fail.
- [ ] **Step 3: Implement both modules.**
- [ ] **Step 4: Run `npm run typecheck && npx vitest run`.** Expected: pass.
- [ ] **Step 5: `npm run build`, then commit** `refactor: read store signs and payment terms in shared helpers`. No check uses the helpers yet, so a caller sees no change.

---

### Task 2: The agent-payment rules

**Files:**
- Create: `src/rules/acp.ts`, `ucp.ts`, `ap2.ts`, `x402.ts`, `mpp.ts`, `agent-checkout.ts` (all under `src/rules/`)
- Modify: `src/rules/index.ts`, `catalog/rules.json`, `scripts/unchecked-rules.txt`
- Test: one `test/rules/<rule-id>.test.ts` per check

**Interfaces:**
- Consumes: everything Task 1 produces; `sameHostname` (`src/own/access.ts`); `cut`, `Check` (`src/own/check.ts`).
- Produces: the checks `acp`, `ucp`, `ap2`, `x402`, `mpp` and `agentCheckout`, registered in this order: `agentCheckout, acp, ucp, x402, mpp, ap2`.

All judge the site. "Store" means that `storeSigns` gives a reason. "Not found" means that the reader gave `none`.

| Rule | What it asks for | pass | warn | fail | skip |
| --- | --- | --- | --- | --- | --- |
| `acp` | The discovery document at `/.well-known/acp.json` | It is an ACP document and has all required fields; the message names its version and services | It is an ACP document, but a required field is missing or wrong; the message names the first. Or it is not found, is `unsure`, and the site is a store | Not found and not `unsure`, on a store | Not found, and no sign of a store: `NO_STORE` |
| `ucp` | The profile at `/.well-known/ucp` | A UCP profile whose `version` is a date and whose `services` is an object with one key or more; the message names the version and how many capabilities it has | A UCP profile without one of these, or behind a redirect to another address. Or it is not found, is `unsure`, and the site is a store | Not found and not `unsure`, on a store | Not found, and no sign of a store: `NO_STORE` |
| `ap2` | AP2 in the agent card | The card has an AP2 extension by `ap2Extension`, or the UCP profile has an AP2 capability by `hasAp2Mandate` | | There is an agent card without AP2, on a store, and the UCP profile has none | No agent card and no AP2 in a UCP profile: `no A2A agent card, so no store agent to judge`. Or a card on a site with no sign of a store |
| `x402` | A 402 answer with x402 terms | A page or an asked operation gives `terms`. Or `/openapi.json` names x402 for an operation, and none of those could be asked | An x402 answer that is `incomplete`. Or operations that name x402 were asked, and none gave terms. Or a 402 that carries no known terms | Every 402 with known terms is MPP only, and nothing names x402 | No 402 seen, and nothing names x402: `no request asked for payment` |
| `mpp` | MPP terms in `/openapi.json` | One operation or more has a `complete` MPP offer and declares a `402` response; the message counts them | MPP offers exist, but none is complete, or no operation with a complete one declares a 402. Or the site charges and the document is `unsure` | The site charges, and no operation has MPP terms: the document is not found, has no `x-payment-info`, or names other protocols only | The site shows no sign that it charges for requests |
| `agent-checkout` | One way for an agent to pay | One of the ways below; the message names the first | A store with none of them | | No way, and no sign of a store: `NO_STORE` |

- **`acp` required fields,** checked in this order: `protocol.name` is `acp` in any letter case; `protocol.version` is `YYYY-MM-DD`; `protocol.supported_versions` is a list with an entry; `api_base_url` is an `http(s)` URL; `transports` is a list with an entry; `capabilities.services` is a list with an entry. Unknown services and transports are not judged, since each version of the protocol can add some. The check does not call `api_base_url`.
- **`acp` and `ucp` on a store without the file fail.** The titles say that support is announced or a profile is published, and the ACP document says that a 404 means no support. An owner who does not want the protocol excludes the rule. The verdict needs both signs of a store.
- The file is judged before the store: a site that publishes the file is held to it, store or not, and `storeSigns` is called only when the file is not found.
- **`ucp` redirect:** the standard forbids one. It warns when the path changed, or when the hostname changed by `sameHostname`. A redirect from `example.com` to `www.example.com`, or from `http` to `https`, with the same path is the site's own and does not warn.
- **`ucp`, not judged:** `payment_handlers` (its place and duty changed between versions), `keys`, the profiles in `supported_versions`, and the `Cache-Control` header that the standard asks for, because the rule's `reach` is `local`.
- **`ap2`:** the current AP2 text announces support through UCP, so that counts, and the catalog text says so. The profile is asked for only when the card does not pass. `ap2` fails only with a card and both signs of a store. A missing card is what `a2a-agent-card` judges.
- **`ap2` errors:** when the card cannot be read (429, 5xx, rejected) and the profile does not pass, it throws. The same the other way round, before a `fail` or a `skip`.
- **`x402`,** in this order: `pass` for `terms`; `warn` for `incomplete`; throw `unread` when it is set; `pass` when operations name x402 and every such `answer` is `null`; `warn` when operations name x402 and one was asked; `fail`; `warn` for a 402 without known terms; `skip`. The throw stands there because terms may be in what was not read, such as an operation that answered 503. A site that takes MPP and x402 passes both rules.
- **`mpp`, a site charges when** a paywall has x402 `terms` or `mpp`, or an operation is `priced`. A 402 without known terms, or a declared 402 alone, is no such sign: hosts answer it for an unpaid site, and payment APIs for a declined card. Order: `pass`; `warn` for offers; throw `unread` when it is set; the rest as in the table.
- Only the key `402` of `responses` declares the response. `4XX` and `default` do not: the draft asks for `402`.
- **`agent-checkout`, the ways,** in this order: a UCP profile with a capability whose last segment is `checkout`; an ACP document whose services include `checkout`; `hasAp2Mandate`; an AP2 extension whose `roles` is `null` or includes `merchant`; a paywall with x402 `terms` or `mpp`; an operation with a `complete` MPP offer or with x402.
- **`agent-checkout` never fails.** A store can take orders from an assistant through ACP or a payment provider without any public file: the ACP document is optional, and sellers join a platform by an agreement. Nobody can see from outside that it does not. The title does not say that something is published, so absence is no proof. The `warn` message: `no public sign that an agent can pay: no UCP, ACP or AP2 checkout and no x402 or MPP terms`.
- When a source of `agent-checkout` throws, or `unread` of the charges is set, and no other source gives a way, the check throws the first reason, before `storeSigns` is asked.

Catalog text (append to the description):
  - `acp`: `Rollcall's own check judges a site that has the file or that is a store, which takes two signs on up to 50 of the scanned pages: a product with an offer, and a cart or checkout of its own.`
  - `ucp`: the same sentence.
  - `ap2`: `The AP2 capability of a UCP profile counts as well. Rollcall's own check does not judge a site without an agent card, or one that shows no product with an offer and no cart.`
  - `x402`: `Rollcall's own check looks at the scanned pages and at up to 5 read operations that /openapi.json describes as paid, and never pays. It skips a site that asks for no payment, and only warns about a 402 without known payment terms.`
  - `mpp`: `Rollcall's own check reads /openapi.json, where one paid operation needs an offer with intent, method and amount, and a 402 response. It skips a site that shows no sign of charging for requests.`
  - `agent-checkout`: `Rollcall's own check looks for a checkout in a UCP profile or an ACP document, for AP2, and for x402 or MPP payment terms. It warns, and never fails, when a store shows none of them, because an agreement with a platform leaves no public trace.`

- [ ] **Step 1: Write failing tests.** Each rule: one case per filled cell; `judgeShell` from `test/rules/shell.ts` with every path the check asks (all `skip`); one JSON body for every address (`skip`, and `fail` for `acp` and `ucp` on a store); a 503 that rejects. Then:
  - `acp`: each required field missing or wrong; `ACP` in capitals; 403 on a store and on another site; a broken `{` body on a store.
  - `ucp`: a `2026-01-11` profile, a `2026-04-08` profile with `services` lists, `services: {}`; a redirect to `www.` (pass), to another path and to another host (`warn`).
  - `ap2`: a card at the older path; AP2 in the UCP profile only; a card without AP2 on a blog (`skip`) and on a store (`fail`); the card 503 with and without AP2 in the profile.
  - `x402`: a page of the run that answers 402; an operation that answers 402; x402 named only by a POST (`pass`), and by a GET that answers 200 (`warn`); a home page that answers 402 with a host's HTML notice (`warn`); MPP only (`fail`); `/openapi.json` 503 without a 402 (throws).
  - `mpp`: `offers[]`, the flat form and the `protocols` form each pass; an offer without `402` in `responses`; an x402 site without a document (`fail`); a document that declares a 402 and no price (`skip`).
  - `agent-checkout`: each way alone passes; an AP2 card with only the role `shopper` on a store (`warn`); a UCP profile with a catalog and no checkout on a store (`warn`); one source 503 and another that passes.
- [ ] **Step 2: Run `npx vitest run test/rules`.** Expected: the new tests fail.
- [ ] **Step 3: Implement and register the six checks,** edit the catalog text, and remove `acp`, `agent-checkout`, `ap2`, `mpp`, `ucp` and `x402` from `scripts/unchecked-rules.txt`.
- [ ] **Step 4: Run `npx vitest run && npm run test:scripts`.** Expected: pass. Update snapshots with `npx vitest run -u` only for the edited descriptions, and read the diff.
- [ ] **Step 5: `npm run build`, then commit** `feat: check the agent payment protocols natively`.

---

### Task 3: Documentation and full verification

**Files:**
- Modify: `README.md`, `test/catalog.test.ts`, `site/` only where `site/test/facts.test.ts` asks for it

- [ ] **Step 1: Add a test to `test/catalog.test.ts`:** every rule of the job `payments` whose `reach` is `local` or `public` is a key of `CHECKS`. Expected: it passes. Do not test the whole `ecommerce` profile here: it shares rules with `app`, whose checks come from another issue.
- [ ] **Step 2: Update `README.md`,** only what a caller sees change:
  - "Requests": the checks of payment protocols read well-known files and `/openapi.json`. They ask for a few GET operations that the document describes as paid, to see the payment terms. They send no payment, no form and no POST, and never open a cart or a checkout.
  - The `rollcall` row under "Where your URLs are sent", and the paragraph below it that lists the other hosts: such an operation can be on a subdomain of the site when `/openapi.json` names it as the server.
  - "Profiles": the rules about agent payments are skipped on a site that shows no sign of a store. To have a store recognized, include a product page among the pages. A store that does not want a protocol [excludes](../../../README.md#exclude-a-rule) its rule.
  - The preview note: when `scripts/unchecked-rules.txt` is empty after Task 2, replace the sentence that own mode does not check every rule yet with one that says that every rule it can judge has a check, and that new rules are still to come. When the file still has ids, leave the note as it is. The word "preview" stays in both cases, because the spec drops it with the last of the new rules.
- [ ] **Step 3: Read `docs/catalog.md`.** No `reach`, field or convention changed, so it needs no edit. If another plan has added a list of the helpers or of the checks, add these there.
- [ ] **Step 4: Run everything:** `npm run typecheck && npm run test:coverage && npm run typecheck:scripts && npm run test:scripts && npm run lint:workflows && npm run build && git status --short`. From `site/`: `npm run typecheck && npm test`. Expected: all pass at 100% coverage, and nothing uncommitted under `dist/`.
- [ ] **Step 5: Run it on the fixture site.** Start `node scripts/serve-fixture-site.mts &`, then `npx -y node@24 dist/cli.js scan http://localhost:8787/ --scanners rollcall --profile ecommerce --output-dir <scratch folder>/own`. Expected: the six rules are skipped, none is under "Not checked" or "Could not be checked". Stop the server by its process id.
- [ ] **Step 6: Run it on a small store.** In the scratch folder, not in the repository, write a server that gives a home page with a `/cart` link, a product page with JSON-LD `Product` and `offers`, and nothing else. Scan both pages. Expected: `acp` and `ucp` fail, `agent-checkout` warns, `ap2`, `x402` and `mpp` are skipped. Then add a UCP profile with a checkout capability, and a GET operation in `/openapi.json` that answers 402 with x402 version 2 terms. Expected: `ucp`, `x402` and `agent-checkout` pass. Read the server's log: only GET requests, none to `/cart`. Stop the server by its process id.
- [ ] **Step 7: Run it once against the project's own site,** `https://agentic-rollcall.andrewconnell.com/`, with `--profile ecommerce`. It is no store, so none of the six rules may fail or warn. A wrong verdict is a bug in the check: fix it, with a test, in a commit of its own.
- [ ] **Step 8: Commit** `docs: describe the agent payment checks`.
