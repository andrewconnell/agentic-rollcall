---
number: "0013"
title: Add-on findings never change a verdict
status: Accepted
approval_date: 2026-12-31
---

# Add-on findings never change a verdict

## Context

### Problem

- Some rules need data that only a service stores over time, such as whether AI answers cite a page. No scan can judge them.
- A service such as Ahrefs has findings of its own on these and on other rules. Its data is the state of its last crawl, not of this scan, and follows its own rules.
- The service can be down, refuse a key, run out of quota or change its API.
- It needs a secret, which the own scanner ([ADR 0011](0011-rollcall-has-an-own-scanner.md)) does not.

### Goals

1. Show what an outside source knows beside the rule that it is about.
1. Keep the verdict of a rule, and the result of a run, a matter of this scan alone.
1. Keep the secret out of every file and log line.

### Constraints & Considerations

- No blended score ([ADR 0003](0003-no-blended-score.md)), and no text of a source in the catalog ([ADR 0002](0002-catalog-holds-ids-and-own-words-only.md)).
- A mistake in an input stops the run, and an outage does not ([ADR 0006](0006-input-errors-stop-the-run.md)).
- The reports and the config file can be public: a job summary, an artifact, a committed file.

### Options Considered

| Option | Why or why not |
| --- | --- |
| Findings beside the rule, in no count | Chosen |
| The add-on as one more scanner column | Its old data would fail a run that fixed the problem, and an outage would change the tally |
| Findings as warnings | The same, more softly |
| No add-ons | The rules that need stored data stay without any information |

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | An add-on is an optional source of findings, shown beside the rules and apart from everything that counts |
| Rationale | A verdict stays the answer of one check in this run. A reader still sees what the other source says |
| Key Assumptions | A source gives each kind of issue a name that is stable enough to map |
| Approval | 2026-12-31 |

**Verdicts**

- The findings go to a block of their own in the report, never into a row. They change no verdict, tally, badge, output, exit code, list of failing pages or fix prompt.
- A rule that no check judged stays "not checked", also when an add-on has a finding for it.

**Failures**

- An add-on runs only when the config file of the own scanner names it. Aggregate mode has no add-ons.
- An add-on that has no key, is refused, is late or throws is unavailable, with a reason. The run goes on.
- An answer that may not be complete carries a note, so that it does not read as a clean site.
- It does not run for a private or local site. Its data is about the deployed one.

**Secrets**

- A secret is read from the environment only. It is no input and no key of the config file, and an error about `addons` quotes nothing of the file.
- It goes only to the add-on's own host, and no redirect is followed.
- A text of the source that holds the secret, or a piece of it, is dropped. No caught error is passed on, because Node's own can quote the header.

**The catalog**

- `checks` maps the source's own name for an issue, in lower case with single spaces. A finding that no rule maps is shown as unmapped.

## Consequences

Positive Impacts:

- A run gives the same result with and without an add-on, so a caller can add one without risk to a gate.
- A later add-on needs a module, a source in the catalog and ids in `checks`.

Trade-Offs:

- A rule can pass beside a finding that says otherwise. The reader decides which is newer.
- An issue that the source renames is unmapped until someone edits the catalog.
- `fail-on` cannot act on a finding.

Risks & Mitigations:

- The search for the secret in a source's text is a precaution and no proof. A key that is short or holds common words is refused, as ordinary text would hold pieces of it.
- Text of a source can be hostile. It is cut and shown as code in markdown, and as text in HTML.

## References

- Issues: [#52](https://github.com/andrewconnell/agentic-rollcall/issues/52), [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Design: [`docs/specs/issue-044-20261230-own-scanner-design.md`](../specs/issue-044-20261230-own-scanner-design.md)
- Related: [ADR 0002](0002-catalog-holds-ids-and-own-words-only.md), [ADR 0003](0003-no-blended-score.md), [ADR 0006](0006-input-errors-stop-the-run.md), [ADR 0011](0011-rollcall-has-an-own-scanner.md)
- Code: [`src/addons/`](../../src/addons/)
