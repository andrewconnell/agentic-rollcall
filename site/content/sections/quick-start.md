---
title: Quick start
intro: You need a public site and a GitHub repository. To scan from your own machine instead, run `npx @andrewconnell/agentic-rollcall scan https://example.com/` with Node.js 24.2 or later.
docsLink:
  label: Read the full docs
  href: "{{repo}}#readme"
---

1. Know [where your URLs go]({{repo}}#where-your-urls-are-sent). By default, a scan sends them to two services that others run, `isitagentready.com` and `isagentready.com`. The second keeps public rankings, so your site may be listed there. To keep a scan local, set `scanners: rollcall` for [Rollcall's own scanner]({{repo}}#own-mode), or `scanners: afdocs`.

1. Add this workflow as `.github/workflows/agent-readiness.yml`, with your site's URL. It scans once a week and keeps the report files. For anything but a trial, pin the action to the release's commit SHA instead of its tag. For Rollcall's own scanner, add `scanners: rollcall` and a `profile`, such as `profile: content`, under `urls`.

    ```yaml
    name: Agent readiness

    on:
      schedule:
        - cron: '0 13 * * 1'
      workflow_dispatch:

    permissions:
      contents: read

    jobs:
      scan:
        runs-on: ubuntu-latest
        timeout-minutes: 60
        steps:
          - uses: andrewconnell/agentic-rollcall@{{version}}
            with:
              urls: https://example.com/

          - name: Keep the report
            if: always()
            uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
            with:
              name: agentic-rollcall
              path: agentic-rollcall

          - name: Keep the readable report
            if: always()
            uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
            with:
              path: agentic-rollcall/report.html
              archive: false
    ```

1. Run it from the **Actions** tab, and open the job summary. Start with **Fix first**, then open `report.html` from the run's artifacts for [the full report]({{repo}}#open-the-full-report).

1. If you want a failing rule to fail the run, add `fail-on: fail`. First [accept the failures you chose]({{repo}}#accept-a-failure-you-chose), so that they don't count.
