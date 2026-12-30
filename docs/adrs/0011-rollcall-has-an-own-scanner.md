---
number: "0011"
title: Rollcall has an own scanner, built rule-first
status: Accepted
approval_date: 2026-12-30
---

# Rollcall has an own scanner, built rule-first

## Context

### Problem

- Two of the three scanners are hosted. They need a public URL, they have quotas, they can be down, and they decide what is checked.
- [ADR 0001](0001-aggregate-three-scanners-run-no-checks.md) rules out a check of our own. No run can therefore judge a site by this project's own reading of its rules.

### Goals

1. A scan that runs entirely where the CLI or the action runs.
1. One rule list at the center, with the other scanners' checks as cross-references.
1. No change for callers of the three scanners.

### Constraints & Considerations

- A check follows the standards in the `references` of its rule, never a scanner's text, and never code whose licence does not allow it ([ADR 0002](0002-catalog-holds-ids-and-own-words-only.md)).
- A local build has no DNS records, certificate, CDN headers or bot blocking to judge.
- `report.json` has consumers, so its additions are optional and `schemaVersion` stays `1`.

### Options Considered

**Option 1: a rule-first engine**

- Summary: each catalog rule has one check under the same id. A shared fetch layer gives each response to every check that needs it. The engine sits behind the adapter interface.
- Pros: the rule list is the center. The reports, the accept file and a run with other scanners need no second code path.
- Cons: the most work at the start.

**Option 2: one more adapter with its own check ids**

- Summary: the catalog maps the ids onto rules, as it does for the three.
- Pros: quicker to start.
- Cons: profiles and exclusions pass through a mapping for good, and the own scanner stays a guest in an aggregator's list.

**Option 3: wrap afdocs and fill the gaps**

- Summary: keep afdocs for the rules it covers and write only the rest.
- Pros: the least code.
- Cons: a share of the verdicts stays another project's, and two systems pick pages.

**Option 4: stay an aggregator**

- Summary: keep ADR 0001.
- Pros: no check to maintain.
- Cons: the problem stays.

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 1 |
| Rationale | The project owns the rule list, so the list is what the engine is built on |
| Rejected Alternatives | 2 and 3: the list would not be the center. 4: a scan would still depend on services that others run |
| Key Assumptions | The three scanners stay useful as cross-references. A site can be judged without a browser, except for the rules that the catalog marks |
| Approval | 2026-12-30 |

- The own scanner is a second mode of this repository, not a package of its own. Its id is `rollcall`.
- The default of `scanners` stays the three.
- `rollcall` is meant to run in place of the three. A run may name both, and the log and the reports say that this is not the intended use.
- Aggregate mode never judges. Own mode judges only through a check in `src/rules/` that is named by its rule id.
- A check that cannot run gives `error`, and a rule that no check can judge is "not checked". Neither fails a run.
- A rule that needs a rendered page gets no check. No verdict is guessed from the HTML as served.

## Consequences

Positive Impacts:

- A preview build, or a site on a private network that the runner can reach, can be judged.
- No URL goes to a scanning service.
- An outage or a quota of a hosted scanner does not affect an own-mode run.

Trade-Offs:

- This project maintains the checks, and each is one more reading of a standard. Its verdict can differ from another scanner's.
- The bundles carry an HTML parser.

Risks & Mitigations:

- A rule without a check could go unnoticed. The report lists it, and `scripts/unchecked-rules.test.mts` fails when the list in `scripts/unchecked-rules.txt` is out of date.
- A preview could read as a full verdict. The README calls own mode a preview until the rules have their checks.

## References

- Issue: [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Design: [`docs/specs/issue-044-20261230-own-scanner-design.md`](../specs/issue-044-20261230-own-scanner-design.md)
- Supersedes: [ADR 0001](0001-aggregate-three-scanners-run-no-checks.md)
- Related: [ADR 0012](0012-profiles-select-rules-and-exclusions-remove-them.md)
- Code: [`src/adapters/rollcall.ts`](../../src/adapters/rollcall.ts), [`src/own/`](../../src/own/) and [`src/rules/`](../../src/rules/)
