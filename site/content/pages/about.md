---
title: About Rollcall
description: What Rollcall for Agent Readiness is, who maintains it, and how it relates to the three scanners that others make.
type: AboutPage
---

Rollcall for Agent Readiness is a GitHub Action and a command-line tool. By default, it runs three agent-readiness scanners against a website and writes one report, in which checks that mean the same thing share a row. It can also judge a site itself, with a scanner of its own. The code and the npm package are called Agentic Rollcall.

## Who is behind it

[Andrew Connell](https://www.andrewconnell.com/) builds and maintains it as an open source project under the [MIT license]({{repo}}/blob/main/LICENSE). Development happens in the open [on GitHub]({{repo}}), where every change, release and decision record can be read.

## How it relates to the scanners

The three scanners are `isitagentready.com`, `isagentready.com` and `afdocs`. Other people make them. Rollcall is independent of all three: it is not affiliated with them, and none of them endorses it.

- In a scan with these scanners, every verdict comes from one of them. Rollcall adds none, and gives no score of its own.
- Rollcall also has a scanner of its own. It is meant to run in place of the three, not beside them. The [README]({{repo}}#own-mode) describes it.
- When the scanners disagree, the report shows what each one says.
- The rules that group the checks are written for this project and kept in a [public catalog]({{repo}}/blob/main/docs/catalog.md).

## This site

This site is scanned with Rollcall every month, with the three scanners and with Rollcall's own. A rule that does not fit this site is accepted with a written reason, and the rest stay in the report until they are fixed.
