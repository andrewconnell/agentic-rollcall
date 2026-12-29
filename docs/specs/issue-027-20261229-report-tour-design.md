# Report tour on the project site

- Issue: [#27](https://github.com/andrewconnell/agentic-rollcall/issues/27)
- Status: approved 2026-12-29
- Parent design: [Project site](issue-014-20261229-project-site-design.md)

Calls made while writing this, rather than decided by Andrew, are marked *My call*.

## Intent

A visitor sees what a scan gives them before they install anything: the scorecard in the job summary, and `report.html`.

## Goals

- Two tabs, one silent looping video each. Tabs switch only when clicked.
- The videos show a real scan of the project site, from a workflow run that Andrew chose.
- A pause button. A still picture with reduced motion or without JavaScript.
- A video loads only when its tab is open and it is on screen. Target: under 1 MB each.

## Non-goals

- A dark theme for `report.html`. Its tab stays light on the dark site.
- A recording of GitHub's own page around the job summary.

## Approaches

1. **Recorded video, WebM with an MP4 fallback.** *Chosen by Andrew.* Shows sections opening. The cost is re-recording when a report's looks change.
1. **A GIF.** Rejected: larger, limited to 256 colors, and it cannot be paused.
1. **A tall screenshot scrolled by CSS.** Rejected: it cannot show a section opening.

## Design

- `site/tools/report-tour.mts` takes the folder of a downloaded `agentic-rollcall` artifact. It draws `scorecard.md` in GitHub's styles, light and dark, and opens `report.html`. It takes one picture per frame, so a recording never drops frames.
- The run's files are not committed. They hold the scanners' text, and they expire.
- *My call:* the tour opens only the table of all rules, which is in this project's own words. The first job of `report.html`, open by default, is closed for the recording, and its warnings and disagreements are hidden, because they quote the scanners.
- *My call:* the made-up sample scan and the picture drawn from it are removed, because nothing else uses them.
