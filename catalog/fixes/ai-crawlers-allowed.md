---
rule: ai-crawlers-allowed
description: Use when robots.txt shuts an AI search crawler or a user-driven agent out of the whole site.
applies: Public sites that want to appear in AI answers. An owner who keeps these agents out can accept the failure.
needs: decision
---

# robots.txt allows AI crawlers

## Fix

1. Ask the owner which AI agents may read the site. Explain the two kinds. Search and user agents fetch pages to answer a person, such as `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot` and `Perplexity-User`. Training crawlers collect data for models, such as `GPTBot`, `ClaudeBot` and `CCBot`. `Google-Extended` and `Applebot-Extended` are not crawlers but `robots.txt` names that control how crawled content is used. `Google-Extended` covers training and also grounding in Google AI products outside Search. A rule may have no effect on `ChatGPT-User` or `Perplexity-User`, which act for a user.
1. Keep any block of training crawlers that the owner wants. This rule does not ask to remove it.
1. Find where `/robots.txt` comes from: a file in the public folder, a generator in the framework, a CMS setting, or a CDN that writes or prepends rules.
1. Remove the rules that shut out the agents the owner allows. A `Disallow: /` under `User-agent: *` shuts out each agent that has no group of its own.
1. To treat some agents differently, give them their own group. It replaces the `*` group for them, so repeat in it each `Disallow` line that must still apply.

```text
User-agent: GPTBot
Disallow: /

User-agent: *
Disallow: /admin/
```

This is one possible policy. A `Disallow: /` under `*` also removes the site from ordinary search engines.

## Check it worked

```sh
curl -sSL https://example.com/robots.txt
```

For each allowed agent, read its own group, or the `*` group when it has none. No rule there shuts it out of `/`.

## What we did here

No change to `robots.txt`: search crawlers and agents that act for a user are in the group for all agents, with `Allow: /`. Training crawlers have a group of their own with `Disallow: /`. One scanner fails the rule because that group names `Amazonbot`, which Amazon may use to train its models. We accepted that finding, pinned to its message, so that a block of any other crawler counts again ([#80](https://github.com/andrewconnell/agentic-rollcall/pull/80)).
