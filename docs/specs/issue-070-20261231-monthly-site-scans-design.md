# Monthly site scans in both modes — design

- Issue: [#70](https://github.com/andrewconnell/agentic-rollcall/issues/70), part of [#44](https://github.com/andrewconnell/agentic-rollcall/issues/44)
- Approved: 2026-12-31

## Intent

The project site was scanned weekly and after each deploy, with the three scanners only, and monitored daily. Andrew wants only two things to run on their own: one monthly scan of the site in both modes, and the check for catalog drift. Each mode can also be run by hand.

## Design

| Workflow | Trigger |
| --- | --- |
| `site-scan-scanners.yml`: the three scanners | By hand, or called by the monthly run |
| `site-scan-rollcall.yml`: the own scanner, with the `content` profile unless another is given | By hand, or called by the monthly run |
| `site-scan-monthly.yml`: calls both at the same time | The 1st of the month, or by hand |
| `catalog-canary.yml` | The 3rd of the month, or by hand, as before |

- The scans report and never gate, as before. A site that does not answer is not scanned.
- The two scans give their artifacts different names, because the monthly run holds both.
- The canary already reports checks that a scanner added or no longer returns. The issue it opens gets the `bug` label.
- Removed: the weekly scan, the scan after a deploy, and the daily monitor with its script and tests.

## Accepted trade-off

Nothing in this repository watches the live site or its certificate any more. Application Insights on the page reports only what visitors' browsers send, so an outage or an expired certificate shows there only through an availability test.

## Approaches

- **Two workflows and a caller (picked).** Each mode has its own run history and its own button, and the schedule is in one place.
- **One workflow with a mode input.** Less YAML, but one run history for both, and not what was asked for.
