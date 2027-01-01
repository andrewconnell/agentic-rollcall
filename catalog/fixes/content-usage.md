---
rule: content-usage
description: Use when neither robots.txt nor the home page states a Content-Usage preference.
applies: Sites whose owner wants to state AI usage preferences in the IETF form. Others can accept the failure.
needs: decision
---

# Content-Usage preferences are stated

## Fix

1. Read the current drafts first, because the names can change. `draft-ietf-aipref-attach` says where the preference goes, and `draft-ietf-aipref-vocab` defines the labels.
1. Ask the owner for an answer for each use, `y` or `n`. A label left out states nothing. The draft says these definitions have no consensus yet.
   - `train-ai`: training generative AI models.
   - `ai-use`: input to such a model, except input a user chose.
   - `search`: sending people to the source, not summaries. It overrides the other two, so `search=y` permits training of models used only for that search.
1. Publish it in one of two places, or both:
   - a line in a group of `/robots.txt`, under `User-agent`;
   - a `Content-Usage` response header, set on the host, CDN or server. In nginx, an `add_header` in a `location` drops the inherited ones.
1. Give the same answer as any `Content-Signal` line and crawler rules of the site. The two formats use different names: `ai-train=no` there is `train-ai=n` here.

```text
User-agent: *
Content-Usage: train-ai=n, search=y
Allow: /
```

```http
Content-Usage: train-ai=n, search=y
```

A crawler with its own group does not read the `*` group, so repeat the line where it must apply. See https://datatracker.ietf.org/doc/draft-ietf-aipref-attach/.

## Check it worked

```sh
curl -sSL https://example.com/robots.txt | grep -i '^content-usage:'
curl -sSIL https://example.com/ | grep -i '^content-usage:'
```

At least one command prints the preference the owner chose.

## What we did here

The build writes the `Content-Usage` line in `robots.txt` from the same setting as `Content-Signal` ([#76](https://github.com/andrewconnell/agentic-rollcall/issues/76)): `search=y, ai-use=y, train-ai=n`. The group for training crawlers repeats `train-ai=n`, because they do not read the group for all agents.
