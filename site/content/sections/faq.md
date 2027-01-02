---
title: Frequently asked questions
navLabel: FAQ
---

## What does Agentic Rollcall check?

It checks how ready a website is for AI agents, and writes one report with what to fix first. By default, the verdicts come from three scanners that others make. With `scanners: rollcall`, they come from Rollcall's own scanner.

## Is my URL sent to a third party?

By default, yes. A scan sends your URLs to `isitagentready.com` and `isagentready.com`, and the second keeps public rankings, so your site may be listed there. With `scanners: rollcall` or `scanners: afdocs`, no URL goes to a scanning service.

## Do I need an account, an API key or GitHub Actions?

No. The action needs no secrets and no checkout. Outside GitHub Actions, the same scan runs on your own machine with `npx @andrewconnell/agentic-rollcall scan https://example.com/` and Node.js 24.2 or later.

## Does a failing rule fail my workflow?

Not unless you ask for it. By default, a scan only reports. With `fail-on: fail`, a failing rule fails the run, except for the rules that you [accepted with a reason]({{repo}}#accept-a-failure-you-chose).

## Why does the report have no overall score?

The scanners judge different things in different ways, so Rollcall doesn't blend their scores into one. Each scanner's score stays its own, and the report counts the rules that pass, warn and fail.

## Can an AI agent fix what the report finds?

Yes. Each rule that fails or warns gets a prompt with what was found, how to fix it and how to check the fix. Read a prompt before you hand it over, because it quotes text from the scanned site, and review what the agent changed.
