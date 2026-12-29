# Accept list: mark a deliberate failure as accepted — design

- **Issue:** #3
- **Date:** 2026-12-29

## Intent

A site owner can fail a rule on purpose. The author's own site blocks one AI crawler in `robots.txt`, so the rule `ai-crawlers-allowed` fails on every scan, sits first under "Fix first", makes the badge red and trips `fail-on: fail`. That makes `fail-on: fail` unusable for any site with one deliberate choice.

An accept list lets the owner say "this one is on purpose, and here is why". The rule then stops counting against the site. What the scanners said stays visible.

## Goals

- An accepted rule leaves "Fix first" and "Warnings", the tally, the badge and `fail-on`.
- Every scanner's real verdict and message for that rule stay in the scorecard and in `report.json`.
- The owner's reason is shown beside the scanner's current message, every run.
- A mistake in the list is caught before any URL is sent.
- An entry that is no longer needed is pointed out, so the list does not rot.

## Non-goals

- Accepting part of a rule: one page, one scanner or one crawler. A rule is accepted whole.
- Accepting an unmapped check. Unmapped checks already do not count.
- Expiry dates.
- An inline input. The list is a file.

## Anti-goals

- Hiding a failure. An accepted rule is never shown as passing, and never removed from the table.
- Rewriting what a scanner said. The row's verdict stays the scanners' verdict.
- Breaking a consumer of `report.json`. Additions are optional, and `schemaVersion` stays `1`.

## Approaches

| Decision | Chosen | Considered |
| --- | --- | --- |
| How the list is supplied | A YAML file named by a new `accept-file` input. Reasons and pins are prose, a file is reviewed in a PR, and it mirrors `afdocs-config` | An inline `accept` input (a pinned message is awkward in workflow YAML); both (two ways to do one thing) |
| How acceptance is recorded | The row keeps its real verdict and gains an `accepted` note; the tally stops counting it | A new verdict value `accepted` (overwrites the scanners' answer and breaks readers of `report.json`) |
| What happens when the reason behind a failure changes | The rule stays accepted and the scanner's current message is always shown beside the reason. An entry may also pin the message it accepted | Pin always (a scanner rewording a sentence would un-accept everything); expiry dates (red builds on a calendar) |

Andrew chose the third row's behavior. The first two rows are Claude's calls.

## Design

### The file

```yaml
accept:
  - rule: ai-crawlers-allowed
    reason: Amazonbot is blocked on purpose.
  - rule: referrer-policy
    reason: Set at the CDN for the app host only.
    pin:
      isagentready: "No Referrer-Policy header found."
```

- `rule` is a catalog rule id. `reason` is required and not empty.
- `pin` is optional: a map from scanner id to the message that scanner gave when the owner accepted the rule, or to a list of its messages. A list is not empty and holds no message twice. (The list form was decided during review.)
- The file is read and validated once, up front, with the other inputs. A missing file, invalid YAML, a wrong shape, an unknown rule id, a rule listed twice, an unknown scanner id under `pin` or an empty reason is an input error: the run stops before any URL is sent (CLI exit `2`; action `::error::` and exit `1`). The error names the path and the entry, and never echoes file content beyond the rule id.

### When an entry applies

For each entry, after consolidation:

- **The rule's verdict is `fail` or `warn`, and the entry has no pin:** the row is accepted.
- **The entry has a pin:** the row is accepted only when every distinct message that a scanner gave with the status `fail` or `warn` is pinned for that scanner, across all scanned URLs and all checks mapped to the rule. Messages are compared after trimming and collapsing whitespace. A pinned message that no longer occurs does not break the pin. Otherwise the row is not accepted, and the scorecard shows the pinned messages and every current message that is not pinned. (Decided during review: the first version compared one message for each scanner, so a new cause on another URL stayed accepted and unseen.)
- **The rule's verdict is `pass` or `skip`:** nothing to accept. The entry is reported as not needed. This is not an error, because a scanner being unavailable can turn a failing rule into `skip` for one run.

### The report

- `Row` gains an optional `accepted: { reason: string; messages?: Partial<Record<ScannerId, string[]>> }`. `messages` lists every distinct failing or warning message, because a cell keeps only one. `verdict`, `flag` and `cells` are unchanged.
- `Tally` gains an optional `accepted: number`. An accepted row is counted there and in none of `pass`, `warn`, `fail`, `skip` or `applicable`.
- `Report` gains an optional `acceptList: { unused: string[]; unmatchedPins: Array<{ rule: string; scanner: string; pinned: string[]; current: string }> }`, present only when a file was given. `unmatchedPins` has one item for each message that is not pinned; `pinned` is empty when the pin does not name the scanner.
- The badge and `fail-on` read the tally as today, so both follow without their own rule.

### The scorecard

- The tally line gains `N ☑️ accepted` when N is above zero.
- A new section, `### Accepted`, after "Warnings": one entry per accepted row with its title, the owner's reason, and each scanner's status and every distinct current message, so a change in the cause is visible every run.
- A rule whose pin no longer matches stays under "Fix first" or "Warnings" with extra lines: the pinned messages and every current one that is not pinned.
- Under "Accepted", a short list of entries that are not needed, with the words "passes now; remove it from the accept file".
- In "All rules", an accepted row keeps its real dots and gets ☑️ beside its title. The legend explains it.
- All text from the file goes through the same escaping as scanner text, and through the log neutraliser when logged.

### Inputs and outputs

- New action input `accept-file` (default empty) and CLI flag `--accept-file`.
- New action output `accepted`.
- The run log states how many rules were accepted, names them up to a cap, and names entries that are not needed or whose pin no longer matches.

### Docs

- A README section with the file format, the Amazonbot example, and how to copy a message into a pin from `report.json`.
- An ADR: a rule is accepted whole, the verdict is never rewritten, pins are optional.
- An example file under `examples/`, checked by the examples test.

## Left to the builder

- Where in the code the acceptance step sits (after `consolidate`, before rendering), and the names of internal functions.
- The exact wording of scorecard lines and error messages.
- Whether the shortened job summary keeps the "Accepted" section (it should keep at least the count).
