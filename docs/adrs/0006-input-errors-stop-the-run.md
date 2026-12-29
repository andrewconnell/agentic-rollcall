---
number: "0006"
title: Input errors stop the run, scanner outages do not
status: Accepted
approval_date: 2026-12-29
---

# Input errors stop the run, scanner outages do not

## Context

- An unavailable scanner never fails a run, so that a third party's outage does not break a caller's workflow.
- The afdocs adapter read the `afdocs-config` file itself, so a wrong path made afdocs unavailable and the run stayed green.
- With `scanners: afdocs` and `fail-on: fail`, a typo in that path gave a gate that always passed.

### Constraints & Considerations

- Every other wrong input already stops the run.
- The hosted scanners receive the URLs as soon as the scan starts.

### Options Considered

**Option 1: Report a wrong config as an unavailable scanner**

- Pros: the other scanners still report
- Cons: hides the caller's mistake, and a gate can pass with nothing judged

**Option 2: Check the config with the other inputs and stop the run**

- Pros: the mistake shows at once, and no URL is sent for a run that is wrong
- Cons: one wrong file also stops the hosted scanners

## Decision

| Item | Description |
| --- | --- |
| Chosen Solution | 2 |
| Rationale | The caller can fix an input. The rule for outages protects against what the caller cannot fix. |
| Rejected Alternatives | 1: a green run that judged nothing reads as a pass. |

The CLI exits `2`, and the action writes an `::error::` line and exits `1`. "Unavailable" is kept for a scanner's own failure.

## Consequences

Positive Impacts:

- The config is read once, up front, and the adapter receives it parsed.
- An error names the path and the position, and quotes nothing of the file.

Trade-Offs:

- The file is checked also when afdocs does not run.
- afdocs itself judges unknown check ids in `checks` and `skipChecks`, an invalid `url` and the values under `options`, so one that it rejects still shows as unavailable. With `scanners: afdocs`, that run is green with nothing judged.

## References

- Issue: [#1](https://github.com/andrewconnell/agentic-rollcall/issues/1)
- Design: [`docs/specs/agentic-rollcall-design.md`](../specs/agentic-rollcall-design.md)
- Related: [ADR 0001](0001-aggregate-three-scanners-run-no-checks.md)
- Code: `parseInputs` in [`src/inputs.ts`](../../src/inputs.ts)
