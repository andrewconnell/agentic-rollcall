---
number: "0016"
title: Private addresses are refused, and hosts are resolved before they are asked
status: Accepted
approval_date: 2026-12-31
---

# Private addresses are refused, and hosts are resolved before they are asked

## Context

### Problem

- Pages, files and redirects of a scanned site name addresses that the own scanner asks. A hostile or careless site can name one inside the network of the machine that runs the scan, such as a cloud's metadata service.
- A report can quote an answer, and reports can be public.
- A public name can lead to a private address, so the text of an address is not enough.

### Goals

1. Keep a scan of a public site out of private networks.
1. Let a caller scan a private or local site on purpose.
1. Say plainly what the guard does not cover.

### Options Considered

| Option | Why or why not |
| --- | --- |
| Judge the host as written, and resolve each name before the first request to it | Chosen |
| Judge the host as written only | A public name that leads to a private address gets by |
| Connect only to the address that was checked | It closes the gap named under Risks, but needs a connection layer of our own in place of the runtime's `fetch`. It also does not work through a proxy that resolves names itself |
| No guard, only a warning in the docs | One link on a scanned page would be enough to reach a private service |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | When the scanned site is public, the fetch layer refuses a private or local host, by its text and by the addresses that its name leads to |
| Rationale | One guard in the one place that sends requests covers every check, and every redirect that is followed |
| Key Assumptions | The scanner and its requests get the same answer from the resolver |
| Approval | 2026-12-31 |

- **As written:** private, local and reserved IP ranges, names without a dot, and endings that only private networks use, are refused.
- **By name:** a host name is resolved once in a run, before the first request to it. It is refused when any of its addresses is private.
- **Unknown:** a name that cannot be resolved is not asked, except that of the scanned site, so that the report has the reason of the failed request.
- **The scanned site is no exception.** When its public name leads to a private address here, its pages give errors with that reason.
- **One exception:** the host and port of `pages.sitemap.url` in the config file, which the caller names.
- **A private or local site** is scanned without this limit. The caller chose it.
- A refusal says nothing of the site, so no rule fails for it.

## Consequences

Positive Impacts:

- A check cannot forget the guard, because every HTTP request goes through the fetch layer.
- Mistakes such as a link to `localhost` give a clear reason and no request.

Trade-Offs:

- On a machine that reaches the web through a proxy and cannot resolve names, only the scanned site is asked.
- A public site that is tested from inside its network, under a name that leads to a private address there, cannot be scanned by that name.
- Each host costs one lookup more.

Risks & Mitigations:

- **This is no defense against a hostile DNS server.** The name is resolved again when the request is sent, and can then lead to another address than the one that was checked. The docs say to scan only sites that you trust from a machine that can reach private services.

## References

- PR: [#53](https://github.com/andrewconnell/agentic-rollcall/pull/53), the fetch layer
- PR: [#57](https://github.com/andrewconnell/agentic-rollcall/pull/57), the guard
- Issues: [#48](https://github.com/andrewconnell/agentic-rollcall/issues/48), [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Details: [`docs/own-scanner-requests.md`](../own-scanner-requests.md#private-addresses)
- Related: [ADR 0011](0011-rollcall-has-an-own-scanner.md), [ADR 0014](0014-the-own-scanner-asks-only-safe-api-operations.md), [ADR 0015](0015-the-only-post-is-a-fixed-mcp-exchange.md)
- Code: [`src/own/local.ts`](../../src/own/local.ts), [`src/own/fetcher.ts`](../../src/own/fetcher.ts)
