---
number: "0002"
title: The catalog holds ids and own words only
status: Accepted
approval_date: 2026-12-29
---

# The catalog holds ids and own words only

## Context

- A rule catalog must say which checks of the three scanners mean the same thing.
- Each rule needs a title, a description and fix guidance.

### Constraints & Considerations

- This project is MIT. The `isagentready/isagentready` repository is AGPL-3.0.
- A scanner's text is its authors' work.

### Options Considered

**Option 1: Ids, own words and links**

- Pros: the MIT licence stays clean; guidance stays current at its source
- Cons: a reader follows a link for the fix

**Option 2: Copy the scanners' check texts**

- Pros: richer report with less writing
- Cons: binds the project to other licences; copies go stale

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 1 |
| Rationale | Licence safety. |
| Amended 2026-12-30 | Fix guidance may also be an entry in our own words, in `catalog/fixes/`. The ban on a scanner's text stays. |
| Rejected Alternatives | 2: licence risk. A link gives the same guidance. |

## Consequences

Positive Impacts:

- Fix guidance links to a scanner's page for the check, where it has one, and to the governing standard, where there is one.

Trade-Offs:

- Every title, description and fix entry is written by hand.
- A fix entry can go stale. The `references` of the rule in `catalog/rules.json` are the authority.
- A check no rule maps is reported as unmapped until the catalog is edited.

## References

- Issue: [#1](https://github.com/andrewconnell/agentic-rollcall/issues/1)
- Design: [`docs/specs/agentic-rollcall-design.md`](../specs/agentic-rollcall-design.md)
- Amendment: [#32](https://github.com/andrewconnell/agentic-rollcall/issues/32), [`docs/specs/issue-032-20261229-site-findings-design.md`](../specs/issue-032-20261229-site-findings-design.md)
- Rule: [`docs/catalog.md`](../catalog.md#licence-rule)
