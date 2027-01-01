---
rule: ai-txt
description: Use when neither /ai.txt nor /.well-known/ai.txt states a policy.
applies: Sites whose owner wants this extra policy file. Few systems read it, so others can accept the failure.
needs: decision
---

# An ai.txt policy is published

## Fix

1. Tell the owner that few systems read this file, and that `robots.txt` is what most crawlers follow. Ask whether they want it. If not, stop: they accept the rule.
1. Ask what AI systems may do with the pages, and read the current `robots.txt`. The two must say the same.
1. Read the format at https://site.spawning.ai/spawning-ai-txt. It uses lines in the style of `robots.txt`, and can name kinds of files.
1. Put the file where static files are served, at `/ai.txt`, as UTF-8 `text/plain`. It needs at least one `key: value` line.

This says that nothing may be used:

```text
User-Agent: *
Disallow: /
```

This says that everything may be used:

```text
User-Agent: *
Allow: /
```

1. Publish only the one that the owner chose, and only in `ai.txt`. In `robots.txt`, a `Disallow: /` under `*` would remove the site from search engines. When the policy changes, change both files.

## Check it worked

```sh
curl -sSL -D - https://example.com/ai.txt
```

The status is 200, the type is not HTML, and the body shows the policy the owner chose.

## What we did here

Accepted. Few systems read the file, and it would be a second copy of the policy in `robots.txt`. We listed the rule in our accept file with that reason ([#76](https://github.com/andrewconnell/agentic-rollcall/issues/76)). The steps above are not tested here.
