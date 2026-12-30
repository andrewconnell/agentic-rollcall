---
number: "0012"
title: Profiles select rules, and exclusions remove them
status: Accepted
approval_date: 2026-12-30
---

# Profiles select rules, and exclusions remove them

## Context

- The catalog holds rules for every kind of site. A shop, a documentation site and a blog do not need the same ones.
- A rule that does not apply to a site is noise in its report, and a failure of it says nothing.
- The accept list ([ADR 0007](0007-a-rule-is-accepted-whole.md)) is for a rule that applies and fails on purpose. The check still runs.

### Constraints & Considerations

- In a run with other scanners, those scanners choose their own checks. Rollcall cannot narrow them.
- A mistake in an input stops the run ([ADR 0006](0006-input-errors-stop-the-run.md)).

### Options Considered

| Option | Why or why not |
| --- | --- |
| Profiles select a group of rules, and a list of exclusions removes single ones | Chosen |
| Exclusions only | Each caller would list every rule that is not for their kind of site, and again after each new rule |
| Guess the kind of site | A wrong guess hides rules, and the caller does not see why |
| Use the accept list for rules that do not apply | It mixes "does not apply" with "fails on purpose", and the check runs for nothing |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | The catalog gives each rule its `profiles`. The caller picks one or more, and may exclude single rules with a reason |
| Rationale | A profile follows the catalog when it gains a rule. An exclusion records why one rule does not fit |
| Key Assumptions | Four kinds of site and `base` are enough to group the rules |
| Approval | 2026-12-30 |

- The profiles are `content`, `docs`, `ecommerce`, `app` and `all`. A `base` rule is in every profile.
- The default is `all`. Rollcall does not guess the kind of site.
- A rule outside the profiles is not run and is in no count. The report names the profiles and says how many rules they left out.
- An excluded rule is not run and is in no count. The report lists it with its reason, and a reason is required.
- An accepted rule is run and shown, and is counted only as accepted.
- An exclusion of a rule that the profiles already leave out is named in the report, and is no error.
- Which rules run is decided once, by `selectRules`, from the options and the catalog alone.
- In a run with other scanners, profiles and exclusions decide only what the own scanner runs.

## Consequences

Positive Impacts:

- One committed file says what a site is judged on, and why a rule is left out.
- The report shows what was not judged, so a shorter run does not read as a better one.

Trade-Offs:

- Two files can take a rule out of the failures. The README compares them.
- With the default `all`, a caller who picks no profile sees rules that are not for their site.
- To move a rule to another profile changes what callers are judged on.
- Renaming or removing a rule is an input error for a caller who excludes it.

## References

- Issue: [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Design: [`docs/specs/issue-044-20261230-own-scanner-design.md`](../specs/issue-044-20261230-own-scanner-design.md)
- Related: [ADR 0007](0007-a-rule-is-accepted-whole.md), [ADR 0011](0011-rollcall-has-an-own-scanner.md)
- Code: `selectRules` in [`src/own/select.ts`](../../src/own/select.ts) and `parseOwnConfig` in [`src/own/config.ts`](../../src/own/config.ts)
