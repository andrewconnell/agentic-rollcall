# Project site

- Issue: [#14](https://github.com/andrewconnell/agentic-rollcall/issues/14)
- Status: approved 2026-12-29
- Parent design: [Agentic Rollcall](agentic-rollcall-design.md#project-site)

Calls made while writing this, rather than decided by Andrew, are marked *My call*.

## Intent

Give Rollcall for Agent Readiness a one-page site at `https://agentic-rollcall.andrewconnell.com/`, like the other project sites. A site owner learns what the tool does and adds it to a workflow, or hands an agent a runbook that does it. The site is also the live target of the action's end-to-end test.

## Goals

- The page says what the tool does, where URLs are sent, and how to add the action.
- The page's claims are tested against `README.md` and `action.yml`, so they cannot drift.
- A push to `main` that touches the site, or a release, redeploys it.
- This repo's own action scans the live site weekly and after each deploy.

## Non-goals

- The Marketplace listing and the npm publish of the CLI.
- The scorecard redesign (#8). The screenshot is retaken when that lands.
- Analytics other than Ahrefs, and a consent banner.
- A new visual design.

## Anti-goals

- A page that hides that two of the scanners are third-party services that receive the caller's URLs.
- A scan finding that blocks a deploy.
- A change under `site/` alone that cuts a release.

## Approaches

1. **Copy `site/` from `purge-or-keep`.** *Chosen by Andrew.* It is already adapted to a GitHub Action, and the look matches the other project sites. The cost is one more copy of the template to keep in step.
1. **Start from Zonekeeper's original template.** Rejected: it is written for a command-line tool, so the changes for an action would be made again.
1. **A new design.** Rejected: it breaks the match with the other project sites and gains nothing the page needs.

## Design

### Page

- Headline: "Three scanners. One list of what to fix."
- Actions: the setup guide, the agent runbook, GitHub. The copy chip holds the `uses:` line of the current release.
- Screenshot: a scorecard made from `example.com` data by this repo's own renderer, in light and dark.
- How it works: scan, match the checks that mean the same thing, take one verdict per rule, read the fix list.
- Features: every verdict is a scanner's, no blended score, disagreements are shown, an accept list, no secrets, and a local-only scan with `scanners: afdocs`.
- Quick start: where your URLs go, add the step, read the scorecard, then `fail-on: fail` if you want it.
- *My call:* the "used on" section is left out until another site uses the action.

### Agent runbook

`llms.txt` has the agent confirm the site's URL and that the human accepts sending it to third parties, including a possible public listing on isagentready.com. It then adds the weekly scan from `examples/weekly-scan.yml`, pinned to a release's commit SHA, opens a pull request and stops.

### Analytics

Ahrefs Web Analytics only, which sets no cookie. Its key comes from the repository variable `AHREFS_ANALYTICS_ID`, passed to the build by the deploy workflow, not from `site.yml`. An unset variable means no analytics and no footer note. Tests use a placeholder key.

*My call:* only a run in `andrewconnell/agentic-rollcall` turns analytics on, so a fork sends nothing.

### Workflows

| Workflow | Job |
| --- | --- |
| `test-site.yml` | Type-check, unit tests, build and linux visual snapshots, on changes to the site or what the page quotes |
| `site-pages.yml` | Build, deploy to GitHub Pages, then call the scan |
| `site-agent-checks.yml` | The scan, with `uses: ./`, weekly, by hand and after each deploy |
| `site-monitor.yml` | Daily check of the live site and its certificate, which opens an issue on failure |

The scan replaces the template's scan scripts, which are not copied. It keeps `fail-on: none`, writes the scorecard to the job summary and uploads the report files.

### Repo changes

- `site` joins `exclude-paths` in `release-please-config.json`.
- Dependabot, the guards and `actions.lock` cover `site/` and the new workflows.
- `docs/site.md` is new. `CLAUDE.md`, `docs/build-code-release.md` and `README.md` describe and link the site.
- `homepage` in `package.json` and the repository's homepage field point to the site once it is live.

## Delivery

1. A pull request with the site, its tests and `test-site.yml`.
1. One-time setup: Andrew turns on Pages with GitHub Actions as the source, the custom domain and, once the certificate is issued, enforced HTTPS, and sets `AHREFS_ANALYTICS_ID`. The DNS record is prepared as a separate change for Andrew to approve.
1. A pull request with the deploy, scan and monitor workflows, merged after the setup. The homepage links follow once the site answers.

## Left to the builder

- The exact copy, within the claims above, and which scorecard sections the screenshot shows.
- The favicon and the artwork of the social image.
