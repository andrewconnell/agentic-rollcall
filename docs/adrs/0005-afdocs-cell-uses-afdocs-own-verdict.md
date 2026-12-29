---
number: "0005"
title: The afdocs cell uses afdocs' own verdict
status: Accepted
approval_date: 2026-12-29
---

# The afdocs cell uses afdocs' own verdict

## Context

- afdocs gives each check a verdict for the site and, for many checks, a status for each page.
- It passes some checks on a threshold. `content-negotiation` passes when enough pages return markdown, so a check can pass while some pages fail.
- One cell has to show one status.

### Constraints & Considerations

- Every verdict comes from a scanner. Rollcall runs no checks and forms no opinion of its own.
- The pages that fail must stay visible, because they are what the site owner fixes.

### Options Considered

**Option 1: Worst page status**

- Pros: no failing page sits under a green dot
- Cons: overrides afdocs' threshold, so one page can fail a rule that afdocs passes, beside a message that says it passed

**Option 2: afdocs' own verdict, with the failing pages counted beside it**

- Pros: status and message agree, and tagged and untagged runs follow one rule
- Cons: a green rule can have failing pages

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 2 |
| Rationale | Overriding a scanner's threshold is an opinion of this tool. |
| Rejected Alternatives | 1: it reports a verdict that no scanner gave. |

This covers afdocs only. isitagentready gives one answer per URL and no verdict for the site, so its cell stays the worst of those answers.

## Consequences

Positive Impacts:

- The tally, the badge and `fail-on` follow afdocs' thresholds.
- A page that fails under a passing check does not count as passed when another scanner fails it.

Trade-Offs:

- A green rule can show `(5/50 pages)` and list pages under **Pages to fix**. The legend explains it.
- `fail-on` does not catch a few failing pages while afdocs passes the check.

## References

- Issue: [#1](https://github.com/andrewconnell/agentic-rollcall/issues/1)
- Design: [`docs/specs/agentic-rollcall-design.md`](../specs/agentic-rollcall-design.md)
- Related: [ADR 0001](0001-aggregate-three-scanners-run-no-checks.md), [ADR 0004](0004-scope-difference-is-not-disagreement.md)
- Code: `toChecks` in [`src/adapters/afdocs.ts`](../../src/adapters/afdocs.ts)
