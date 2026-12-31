---
number: "0019"
title: A check step is read-only and never downloads and runs code
status: Accepted
approval_date: 2026-12-31
---

# A check step is read-only and never downloads and runs code

## Context

### Problem

- The **Check it worked** part of a fix entry ([ADR 0018](0018-every-rule-ships-a-fix-entry.md)) is an instruction to an agent, which may run it without asking.
- The site is somebody else's and usually live. A check that submits a form, registers an account or calls a tool can leave data, send a message or cost money.
- A command that fetches a package and runs it gives a stranger's code the rights of the agent.
- A rule can be passed by publishing something untrue or by turning a protection off.

### Goals

1. Make a check safe to run on a live site.
1. Keep the owner in charge of each choice that is theirs.

### Options Considered

| Option | Why or why not |
| --- | --- |
| Checks that only read, and a test copy for a trial | Chosen |
| Run a validator or a client by `npx` or a similar command | A better test for some rules, but it runs downloaded code on the owner's machine |
| Let the check try the real thing on the live site | It is the surest test, and the one that can do harm |
| No check, only a new scan | The scan sees a change only after it is deployed, and does not judge every rule |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | A rule for whoever writes or reviews an entry: a check reads, a trial goes to a test copy, and the owner decides |
| Rationale | An agent can run a check without changing the site, also when the fix is wrong |
| Key Assumptions | The tools that a check uses, such as `curl`, `jq`, Python or a browser console, are there or can be replaced |
| Approval | 2026-12-31 |

- **Read-only:** a command in a check changes nothing on the site.
- **No downloaded code:** no command fetches a package and runs it. To ask a registry whether a package exists is fine. To try the package is left to the owner.
- **Trials:** a step that has an agent call a tool or submit a form names a test copy of the site, never the live one. A purchase is tested only in the provider's test mode.
- **The fixed MCP messages** that open a connection and list the tools are no trial, and may go to the live server ([ADR 0015](0015-the-only-post-is-a-fixed-mcp-exchange.md)).
- **Honest:** no entry tells anyone to publish something that is not true of their site in order to pass.
- **Protections:** no entry tells anyone to turn a protection off without asking the owner.

## Consequences

Positive Impacts:

- A check can be run again at any time.
- "Change nothing and accept the rule" is a valid end of an entry.

Trade-Offs:

- Some checks prove less than a real trial would.
- An owner without a test copy cannot do the trials.

Risks & Mitigations:

- No test enforces this decision. The guard for the entries checks their form, so a reviewer must read each command.
- A request that only reads can still cost money, such as a question to a language model. The entry for `nlweb-ask` says to ask the owner first and to run it once.

Follow-Up Actions:

- Two entries do not name a test copy yet. `webmcp-coverage` says to use each form by hand, and `agent-task-access` has the owner ask a client for one task that only reads.

## References

- PR: [#59](https://github.com/andrewconnell/agentic-rollcall/pull/59)
- Issues: [#51](https://github.com/andrewconnell/agentic-rollcall/issues/51), [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Format: [`docs/catalog.md`](../catalog.md#fix-entries)
- Related: [ADR 0015](0015-the-only-post-is-a-fixed-mcp-exchange.md), [ADR 0017](0017-a-fix-prompt-quotes-a-scan-only-as-data.md), [ADR 0018](0018-every-rule-ships-a-fix-entry.md)
- Entries: [`catalog/fixes/`](../../catalog/fixes/)
