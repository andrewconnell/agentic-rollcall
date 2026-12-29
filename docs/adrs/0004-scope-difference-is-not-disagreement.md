---
number: "0004"
title: A scope difference is not a disagreement
status: Accepted
approval_date: 2026-12-29
---

# A scope difference is not a disagreement

## Context

- The scanners judge different pages: `urls`, the whole site, or a page list.
- A pass beside a fail can mean two opinions, or two sets of pages.

### Constraints & Considerations

- A disagreement must not be hidden behind one verdict.

### Options Considered

**Option 1: Mark every pass beside a fail as a disagreement**

- Pros: simple
- Cons: reports pages as opinions

**Option 2: Compare the failed pages with the passed pages**

- Pros: separates the two cases
- Cons: needs page lists, which not every answer has

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 2 |
| Rationale | A disagreement is worth reading only when the scanners judged the same thing. |
| Rejected Alternatives | 1: noise that hides the real cases. |

## Consequences

Positive Impacts:

- **Scanners disagree** holds every pass against a fail that the page lists cannot show to be a scope difference.
- The verdict is still the worst answer in both cases.

Trade-Offs:

- A failing scanner that names no page is always a disagreement, whatever pages were judged.
- A passing answer without pages counts as an answer about the first URL.

## References

- Issue: [#1](https://github.com/andrewconnell/agentic-rollcall/issues/1)
- Design: [`docs/specs/agentic-rollcall-design.md`](../specs/agentic-rollcall-design.md)
- Code: `flagOf` in [`src/consolidate.ts`](../../src/consolidate.ts)
