---
number: "0014"
title: The own scanner asks only safe operations of a live API
status: Accepted
approval_date: 2026-12-31
---

# The own scanner asks only safe operations of a live API

## Context

### Problem

- Some rules are about how an API behaves: whether it answers as documented, how it reports an error, which limits and origins it states, how it asks to be paid. A description of the API cannot show that.
- The API is live, and the scanned site's own files choose the addresses. A `GET` can change something or cost money, although it should not.

### Goals

1. Judge the live behavior without any setup by the caller.
1. Change nothing, buy nothing and stay on the scanned site.
1. Let the owner stop these requests.

### Constraints & Considerations

- The run holds no credentials for the API and asks for none.
- An operation that is not asked leaves a rule skipped with the reason. It never fails the rule.

### Options Considered

| Option | Why or why not |
| --- | --- |
| Ask a few operations that pass strict tests, on by default | Chosen |
| Opt-in: ask nothing unless the owner lists the addresses in the config file | Rejected for now. It is the safest, but the rules would be skipped for every caller who does not write that list |
| Judge the description only | It cannot tell a working API from a document about one |
| Ask every operation that is described | Too many requests, and too many chances to change something |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | The checks ask a small fixed number of operations by default, each only when it passes every test below |
| Rationale | A default run gives a verdict on the live API. The tests leave out what is known to be unsafe, and an exclusion stops the rest |
| Key Assumptions | An operation that is described as a public `GET` without a required value is, as a rule, safe to ask |
| Approval | 2026-12-31 |

**Every operation**

- Only `GET`, without a body, credentials or a payment.
- Only one that the site's own API description lists, with no path template and no required parameter.
- Only on the exact origin of the scanned site: scheme, host and port. No redirect is followed.
- Only when no word of buying, paying, signing in or changing something is in its address, `operationId` or `summary`. This word test is a precaution and not a guarantee.

**The API rules:** `openapi-works`, `api-errors`, `api-rate-limits`, `cors-policy`

- At most 3 operations in a run, the first that qualify, so that each run asks the same ones.
- At most 2 requests more: an address below the API that does not exist, and one of these addresses again with an `Origin` header.
- An operation with a security requirement, a request body or a deprecation mark is not asked. Nor is one that states no success response.
- An operation that is described as paid is not asked. When `/openapi.json` is there but cannot be read, no operation of another document is asked, because it may be paid.

**The payment rules:** `x402`, `mpp`, `agent-checkout`

- Only these ask an operation that is described as paid, at most 5 in a run. Without a payment, a server that charges answers `402`.
- An operation with a security requirement, of its own or of the whole document, is not asked. A payment is no sign-in: a requirement that names only security schemes of a payment protocol does not count. These are the HTTP scheme `Payment` of MPP, and an API key in the header `X-PAYMENT` or `PAYMENT-SIGNATURE` of x402. The name that the document gives a scheme decides nothing.
- An operation under an API address that the site's ACP or UCP file names is not asked.

**Stopping them**

- Excluding all seven rules stops every request to the API. So does a profile without them: the API rules are in `app`, the payment rules in `ecommerce`. The default profile is `all`.

## Consequences

Positive Impacts:

- A run without a config file judges the live API.
- The number of requests is known before the run, and the README states it.

Trade-Offs:

- An owner who does not read the README has their API asked. Opt-in would have avoided that.
- An API on another host, such as `api.example.com`, is not asked, and the rules that need it are skipped.
- The word test holds back harmless addresses too, such as `/address`. That costs a skip.

Risks & Mitigations:

- A `GET` that changes something or costs money, and that neither the document nor its words give away, is asked. The README says so and names the rules to exclude.
- If that proves to do harm, opt-in is the alternative to go back to.

## References

- PR: [#56](https://github.com/andrewconnell/agentic-rollcall/pull/56)
- PR: [#57](https://github.com/andrewconnell/agentic-rollcall/pull/57)
- Issues: [#48](https://github.com/andrewconnell/agentic-rollcall/issues/48), [#49](https://github.com/andrewconnell/agentic-rollcall/issues/49), [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Details: [`docs/own-scanner-requests.md`](../own-scanner-requests.md#operations-of-your-api)
- Related: [ADR 0011](0011-rollcall-has-an-own-scanner.md), [ADR 0012](0012-profiles-select-rules-and-exclusions-remove-them.md), [ADR 0015](0015-the-only-post-is-a-fixed-mcp-exchange.md), [ADR 0016](0016-private-addresses-are-refused-after-resolving.md)
- Code: [`src/own/api-calls.ts`](../../src/own/api-calls.ts), [`src/own/charges.ts`](../../src/own/charges.ts), [`src/own/refusal.ts`](../../src/own/refusal.ts)
