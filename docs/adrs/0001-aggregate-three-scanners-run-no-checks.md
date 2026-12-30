---
number: "0001"
title: Aggregate three scanners and run no checks
status: Superseded
approval_date: 2026-12-29
---

# Aggregate three scanners and run no checks

> [!NOTE]
> Superseded by [ADR 0011](0011-rollcall-has-an-own-scanner.md): Rollcall also has a scanner of its own. Aggregate mode still works as this record says.

## Context

- `isitagentready.com`, `isagentready.com` and afdocs check overlapping things and report them in different shapes.
- One problem shows up as two or three findings, and a fix is verified in each place.

### Constraints & Considerations

- The scanners change their checks and result shapes.
- A third-party service can be down or rate limited.

### Options Considered

**Option 1: Aggregate the three scanners**

- Pros: no check logic to maintain; verdicts stay the scanners'
- Cons: depends on services and packages others run

**Option 2: Own engine with native checks**

- Pros: no third-party service; works on private URLs
- Cons: much more code; a fourth opinion that needs constant upkeep

**Option 3: Aggregate, then replace checks with native ones**

- Pros: can reduce the dependencies over time
- Cons: two sources of verdicts to reconcile

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 1 |
| Rationale | One report with the existing verdicts solves the problem. |
| Rejected Alternatives | 2 and 3: more upkeep than value. One adapter per scanner keeps 3 possible. |

## Consequences

Positive Impacts:

- A new check is a catalog edit. A fourth scanner is an adapter plus registering its id.

Trade-Offs:

- A hosted scanner needs a public URL and receives it.
- An unavailable scanner never fails a run, so a run can succeed with nothing judged.

## References

- Issue: [#1](https://github.com/andrewconnell/agentic-rollcall/issues/1)
- Design: [`docs/specs/agentic-rollcall-design.md`](../specs/agentic-rollcall-design.md)
- Superseded by: [ADR 0011](0011-rollcall-has-an-own-scanner.md)
