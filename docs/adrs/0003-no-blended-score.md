---
number: "0003"
title: No blended score or grade
status: Accepted
approval_date: 2026-12-29
---

# No blended score or grade

## Context

- Each scanner reports its own level or score.
- One number across them would be easy to read and to put on a badge.

### Constraints & Considerations

- The three scanners judge different things by different methods.

### Options Considered

**Option 1: Count rules and show each native score**

- Pros: every number traces to a scanner or to a verdict
- Cons: no single grade

**Option 2: Weight the three scores into one**

- Pros: one number
- Cons: the weights are arbitrary and move when a scanner changes its method

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 1 |
| Rationale | A weighting of three methods has no sound basis. |
| Rejected Alternatives | 2: it hides what moved and why. |

## Consequences

Positive Impacts:

- The badge shows passing rules over applicable rules.
- Each scanner's headline appears as the scanner reported it.

Trade-Offs:

- Severity does not change the badge count.

## References

- Issue: [#1](https://github.com/andrewconnell/agentic-rollcall/issues/1)
- Design: [`docs/specs/agentic-rollcall-design.md`](../specs/agentic-rollcall-design.md)
