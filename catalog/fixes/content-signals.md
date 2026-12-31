---
rule: content-signals
description: Use when robots.txt has no readable Content-Signal or Content-Usage line.
applies: Sites whose owner wants to say how their content may be used. Others can accept the failure.
needs: decision
---

# robots.txt states how content may be used

## Fix

1. Ask the owner to answer for each use. They may leave any of them out, which says nothing about it.
   - `search`: building a search index and showing links and short excerpts, not AI summaries.
   - `ai-input`: feeding the content into AI models at the time of a query, as in retrieval or grounding.
   - `ai-train`: training or fine-tuning AI models.
1. Find where `/robots.txt` comes from: a static file, a generator, a CMS setting or a CDN. Some CDNs add their own lines, so check the served file first.
1. Add the line inside a group, under its `User-agent` line, with `yes` or `no` for each use. Keep an `Allow` or `Disallow` line in the group.

```text
User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Allow: /
```

1. A crawler with its own group does not read the `*` group. Repeat the line in each group where it must apply.
1. Keep other statements of the same policy, such as blocked crawlers, consistent with it.

The line states a preference. It does not stop a crawler that ignores it. See https://contentsignals.org/ for the meaning of each signal.

## Check it worked

```sh
curl -sSL https://example.com/robots.txt | grep -iE '^(content-signal|content-usage):'
```

It prints the line with the answers the owner gave.

## What we did here

Nothing to do: the live `robots.txt` has `Content-Signal: search=yes, ai-input=yes, ai-train=no` in its group for all agents.
