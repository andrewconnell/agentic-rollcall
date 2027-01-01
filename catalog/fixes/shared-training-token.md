---
rule: shared-training-token
description: Use when robots.txt has no group for the shared AI training token.
applies: Sites whose owner wants one rule for every training crawler that honors the token. Others can accept the failure.
needs: decision
---

# robots.txt uses the shared training token

## Fix

1. Read the current draft, `draft-kelley-aipref-training-preference-signal`, and take the token from it. It is an individual draft with no standing as a standard, so it can change or lapse.
1. Ask the owner whether their content may be used to train AI models.
1. Add a group for the token `__usage_ai-training`, with two underscores at the start. `Disallow: /` says no, and `Allow: /` says yes.

```text
User-agent: __usage_ai-training
Disallow: /
```

1. The `*` group never applies to this token, so the group needs its own `Allow` or `Disallow` line.
1. Support is new, so check which operators say they honor the token. Google has said it plans to during 2027.
1. Keep the groups for named crawlers. Only crawlers that honor the token follow it, and the rest still go by their own names.

See https://datatracker.ietf.org/doc/draft-kelley-aipref-training-preference-signal/.

## Check it worked

```sh
curl -sSL https://example.com/robots.txt | grep -i -A2 '__usage_ai-training'
```

It prints the token with an `Allow` or `Disallow` line that matches the owner's answer.

## What we did here

We added the token to the group that blocks the named training crawlers ([#76](https://github.com/andrewconnell/agentic-rollcall/issues/76)), so one `Disallow: /` covers both.
