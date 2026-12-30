---
number: "0007"
title: A rule is accepted whole
status: Accepted
approval_date: 2026-12-29
---

# A rule is accepted whole

## Context

- A site owner can fail a rule on purpose, such as a `robots.txt` that shuts out one crawler.
- That rule then sits under "Fix first", makes the badge red and trips `fail-on: fail` on every run.
- A gate that always fails for a known reason cannot be used.

### Constraints & Considerations

- Every verdict comes from a scanner ([ADR 0001](0001-aggregate-three-scanners-run-no-checks.md)).
- `report.json` has consumers, so its additions are optional and `schemaVersion` stays `1`.
- A mistake in an input stops the run ([ADR 0006](0006-input-errors-stop-the-run.md)).

### Options Considered

| Option | Why not |
| --- | --- |
| A YAML file named by `accept-file` | Chosen |
| An inline `accept` input | A pinned message is awkward in workflow YAML, and a second way to give the list is one too many |
| A new verdict value `accepted` | It overwrites the scanners' answer and breaks readers of `report.json` |
| A pin on every entry | A scanner that rewords a sentence would un-accept everything |
| A pin on one message for each scanner | A scanner can give a message for each URL and check. A new cause on another URL would stay accepted, and nobody would see it |
| Expiry dates | Builds turn red on a calendar, with no change in the site |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | A YAML file of rules, each with a reason and an optional pin |
| Rationale | A file is reviewed in a PR, holds prose well and mirrors `afdocs-config` |
| Amended 2026-12-30 | Own mode also gives verdicts ([ADR 0011](0011-rollcall-has-an-own-scanner.md)). A pin may name `rollcall` for any rule. |
| Key Assumptions | A rule is small enough to accept or not as one thing |

- A rule is accepted whole: not one page, one scanner or one crawler.
- The scanners' verdict is never rewritten. The row keeps its `verdict`, `flag` and `cells`, and gains an `accepted` note that the tally reads.
- The list is a file, not an inline input.
- A pin is optional. It maps a scanner id to the message that scanner gave, or to a list of its messages. Messages are compared whole, except that differences in whitespace are ignored.
- A pin covers every distinct failing or warning message of every scanner, across all URLs and all checks mapped to the rule. One message that is not pinned breaks it. A pinned message that no longer occurs does not.
- This was decided before the first release with an accept list, because tightening it later would un-accept rules that callers had pinned.

## Consequences

Positive Impacts:

- The tally, the badge and `fail-on` follow one rule, because all three read the tally.
- For an accepted rule, the scorecard shows the owner's reason beside every current message. An entry that is not needed and a broken pin show no reason, and the shortened job summary shows no messages.

Trade-Offs:

- A pin compares messages, not pages or statuses. A new failure that gives a message already pinned stays accepted.
- The report's cells keep one message for each scanner. The full lists are in `accepted.messages` and `acceptList.unmatchedPins`, which exist only when an accept file is given.
- Without a pin, an accepted rule stays accepted whatever the scanners say.
- A pinned message that holds a page count stops matching when the count changes.
- A renamed rule id is an input error for a caller who lists the old one.

## References

- Issue: [#3](https://github.com/andrewconnell/agentic-rollcall/issues/3)
- Design: [`docs/specs/issue-003-20261229-accept-list-design.md`](../specs/issue-003-20261229-accept-list-design.md)
- Code: `parseAcceptFile` and `applyAcceptList` in [`src/accept.ts`](../../src/accept.ts)
