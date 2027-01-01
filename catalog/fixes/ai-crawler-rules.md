---
rule: ai-crawler-rules
description: Use when robots.txt names no AI crawler, or names one in a group with no Allow or Disallow line.
applies: Sites that want their policy for AI crawlers to be explicit. An owner content with the group for all agents can accept the failure.
needs: decision
---

# robots.txt names AI crawlers

## Fix

1. Ask the owner what each kind of AI crawler may read:
   - search and user agents, such as `OAI-SearchBot`, `Claude-SearchBot`, `Claude-User` and `PerplexityBot`;
   - training crawlers, such as `GPTBot`, `ClaudeBot` and `CCBot`.
1. Tell the owner two things. A rule may have no effect on `ChatGPT-User` or `Perplexity-User`. `Google-Extended` and `Applebot-Extended` are not crawlers but `robots.txt` names that control how crawled content is used. `Google-Extended` covers training and also grounding in Google AI products outside Search.
1. Find where `/robots.txt` comes from: a static file, a generator, a CMS setting or a CDN.
1. Add a group for the crawlers the owner decided on. A group may start with several `User-agent` lines. It needs at least one `Allow` or `Disallow` line. Naming a crawler in order to allow it is enough.
1. A crawler with its own group ignores the `*` group. Repeat in the new group each `Disallow` line that must still apply to it.
1. Check each name against the documentation of its operator. A misspelled name matches nothing.

```text
User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
Allow: /
Disallow: /admin/

User-agent: GPTBot
Disallow: /

User-agent: *
Disallow: /admin/
```

The example is one possible policy, not a recommendation.

## Check it worked

```sh
curl -sSL https://example.com/robots.txt
```

A group names each decided crawler and has an `Allow` or `Disallow` line that matches the decision.

## What we did here

The owner decided to block training crawlers, so the live `robots.txt` names them in one group with `Disallow: /` ([#76](https://github.com/andrewconnell/agentic-rollcall/issues/76)). Search crawlers and agents that act for a user stay in the group for all agents, which allows everything.
