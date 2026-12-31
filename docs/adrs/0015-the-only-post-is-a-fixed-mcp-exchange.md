---
number: "0015"
title: The only POST is a fixed exchange with an MCP server
status: Accepted
approval_date: 2026-12-31
---

# The only POST is a fixed exchange with an MCP server

## Context

### Problem

- An MCP server answers messages that a client sends by `POST`. A `GET` cannot show whether it works or which tools it lists.
- Every other request of the own scanner is a `GET`. A `POST` can do anything, and files of the scanned site name the server, also on another host.

### Goals

1. Show whether a server that the site announces answers a client.
1. Never cause an action on the server.
1. Keep one switch that stops every `POST`.

### Options Considered

| Option | Why or why not |
| --- | --- |
| A fixed exchange that opens a connection and lists the tools | Chosen |
| Read the server card only, and send no `POST` | It shows what is announced, not what works |
| Call a tool as a test | A tool can write, send or cost something, and no description of it is proof that it does not |
| Send the exchange only when the owner opts in | Most runs would skip the rule. The messages are those that every client sends first |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | One module sends one kind of `POST`: the messages that open an MCP connection and ask for the list of tools |
| Rationale | It is the least that shows a working server, and the protocol gives these messages no effect beyond a session |
| Key Assumptions | A server does not act on being opened or listed |
| Approval | 2026-12-31 |

**The messages**

- They are `server/discover`, `tools/list`, `initialize` and `notifications/initialized`. No tool is ever called.
- The bodies are fixed, except for the version of Rollcall. Nothing that a site says becomes a part of one.
- No credentials are sent. A server that asks for a sign-in is reported as such. Only the session id and the protocol version that the server gives go back to it, in headers.

**The limits**

- At most 3 endpoints in a run and at most 4 messages to each. One followed redirect repeats a message, so a run sends at most 15.
- A redirect is followed once for each server: only a `307` or `308`, on the same origin, to an address that passes the same tests as the first.
- An endpoint is not asked when it is private ([ADR 0016](0016-private-addresses-are-refused-after-resolving.md)) or when its address fails the word test ([ADR 0014](0014-the-own-scanner-asks-only-safe-api-operations.md)).
- A server that only a link names must be on the site or a subdomain, and gets a `GET` first. It gets no `POST` when it answers like a web page.

**The switch**

- The exchange is made only when `mcp-server-responds` is among the rules of the run. Other rules use its answer and never start it themselves: without that rule they have a `GET` alone.

## Consequences

Positive Impacts:

- Excluding one rule stops every `POST`.
- Several rules share one exchange, so a server is not asked twice.

Trade-Offs:

- Whether a tool works is not judged.
- A server behind a sign-in is not looked into.
- Without `mcp-server-responds`, rules that need the answer can be skipped.
- A new revision of the protocol needs a change to the fixed messages.

Risks & Mitigations:

- The server can be on another host than the site. The messages are the same for all, and the README says that they go there.
- A server can keep a session open, as no `DELETE` is sent. It ends the session by its own rules.

## References

- PR: [#57](https://github.com/andrewconnell/agentic-rollcall/pull/57)
- Issues: [#48](https://github.com/andrewconnell/agentic-rollcall/issues/48), [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Details: [`docs/own-scanner-requests.md`](../own-scanner-requests.md#mcp-servers)
- Related: [ADR 0014](0014-the-own-scanner-asks-only-safe-api-operations.md), [ADR 0016](0016-private-addresses-are-refused-after-resolving.md)
- Code: [`src/own/mcp.ts`](../../src/own/mcp.ts)
