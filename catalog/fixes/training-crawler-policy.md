---
rule: training-crawler-policy
description: Use when robots.txt does not show which model training crawlers are blocked or allowed.
applies: Public sites. An owner who does not want to state a policy can accept the failure.
needs: decision
---

# robots.txt states a policy for training crawlers

## Fix

1. Ask the owner whether their content may be collected to train AI models. Do not block or allow on their behalf.
1. Find where `/robots.txt` comes from: a static file, a generator, a CMS setting or a CDN.
1. Write the answer as a rule that a crawler can act on, with the names that the operators publish, such as `GPTBot`, `ClaudeBot` and `CCBot`. `Google-Extended` and `Applebot-Extended` are not crawlers but `robots.txt` names that control how crawled content is used. `Google-Extended` covers training and also grounding in Google AI products outside Search.
   - To block them, give them a group with `Disallow: /`.
   - To allow them, give them a group with `Allow: /`. That states a policy too.
1. A named group replaces the `*` group for that crawler. Repeat in it each other `Disallow` line that must still apply.
1. A `Content-Signal` or `Content-Usage` line may say the same, but alone it blocks nothing and gives only a warning.

```text
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: CCBot
User-agent: Google-Extended
Disallow: /
```

This does not keep out search or user agents, which have other names. It does also stop the grounding that `Google-Extended` controls. The list is not complete, so review it from time to time.

## Check it worked

```sh
curl -sSL https://example.com/robots.txt
```

A group with an `Allow` or `Disallow` line names the training crawlers the owner decided on.

## What we did here

`robots.txt` already said `ai-train=no` in a `Content-Signal` line, which blocks nothing. We added a group that names the training crawlers, with `Disallow: /` ([#76](https://github.com/andrewconnell/agentic-rollcall/issues/76)). The build writes it from the same setting as the signal, so the two cannot disagree.
