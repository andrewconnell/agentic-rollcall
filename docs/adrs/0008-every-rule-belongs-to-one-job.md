---
number: "0008"
title: Every rule belongs to one job
status: Accepted
approval_date: 2026-12-29
---

# Every rule belongs to one job

## Context

- A report lists each failing rule on its own, so a reader cannot see that one piece of work fixes several.
- The report should answer "what do I fix?" on the first screen.

### Constraints & Considerations

- The catalog serves every caller, so a group cannot fit one site only.
- Rollcall writes no fix instructions ([ADR 0002](0002-catalog-holds-ids-and-own-words-only.md)).
- Accept files name rule ids, which must stay stable.

### Options Considered

**Option 1: A `job` on every catalog rule**

- Summary: the catalog lists the jobs, and each rule names one. A job has an id and a title only.
- Pros: groups follow the work; the same failures always give the same jobs
- Cons: each new rule needs a decision about its job

**Option 2: Group by category**

- Summary: use the `category` that each rule already has
- Pros: no new data
- Cons: "interfaces" holds a third of the rules and mixes unrelated work

**Option 3: Group by shared message**

- Summary: join the rules for which the scanners say the same thing
- Pros: no new data; finds a shared cause in one scan
- Cons: scanners reword their messages, so the groups change without a change to the site

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 1 |
| Rationale | A job is what one person would do in one place. Only the catalog can say that. |
| Rejected Alternatives | 2: too coarse. 3: not stable. |

- `parseCatalog` rejects a rule without a known job and a job that no rule names.
- A job shows when one of its rules fails and is not accepted. Its severity is the highest among those rules.
- A job is a way to read the report. It changes no verdict, tally, badge or `fail-on` result.

## Consequences

Positive Impacts:

- The scorecard, the job summary and `report.html` start with a short list of work.
- A rule can move to another job without breaking a caller.

Trade-Offs:

- A title is general. It names the work, not the cause on one site.

## References

- Issue: [#8](https://github.com/andrewconnell/agentic-rollcall/issues/8)
- Design: [`docs/specs/issue-008-20261229-readable-report-design.md`](../specs/issue-008-20261229-readable-report-design.md)
- Rule: [`docs/catalog.md`](../catalog.md#jobs)
