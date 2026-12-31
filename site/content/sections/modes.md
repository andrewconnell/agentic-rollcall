---
title: Two ways to scan
intro: Both write the same kind of report. The `scanners` setting picks who judges your site.
---

## Three scanners, the default {icon=layers}

Compare what `isitagentready.com`, `isagentready.com` and `afdocs` say about your site. Other people make them, and checks that mean the same thing share a row. The first two are hosted services that receive your URLs. Leave `scanners` unset.

## Rollcall's own scanner {icon=radar}

[Rollcall judges the site itself]({{repo}}#own-mode), with one check per rule. It runs where the action or CLI runs, and no URL goes to a scanning service. Pick the profiles that fit your site: content, docs, ecommerce or app. Set `scanners: rollcall`.
