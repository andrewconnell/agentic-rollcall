---
rule: ai-crawlers-allowed
description: Use when robots.txt shuts an AI search crawler or a user-driven agent out of the whole site.
applies: Public sites that want to appear in AI answers. An owner who keeps these agents out can accept the failure.
needs: decision
---

# robots.txt allows AI crawlers

## Fix

1. Ask the owner which AI agents may read the site. Explain the two kinds. Search and user agents fetch pages to answer a person, such as `OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot` and `Perplexity-User`. Training crawlers collect data for models, such as `GPTBot`, `ClaudeBot`, `CCBot` and `Google-Extended`.
1. Keep any block of training crawlers that the owner wants. This rule does not ask to remove it.
1. Find where `/robots.txt` comes from: a file in the public folder, a generator in the framework, a CMS setting, or a CDN that writes or prepends rules.
1. Remove the rules that shut out the agents the owner allows. A `Disallow: /` under `User-agent: *` shuts out each agent that has no group of its own.
1. To admit only some agents, give them their own group. It replaces the `*` group for them, so repeat in it each `Disallow` line that must still apply.

```text
User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
Disallow: /admin/

User-agent: *
Disallow: /
```

## Check it worked

```sh
curl -s https://example.com/robots.txt
```

For each allowed agent, read its own group, or the `*` group when it has none. No rule there shuts it out of `/`.

## What we did here

Nothing to do: the live `robots.txt` has one group, for all agents, with `Allow: /`.
