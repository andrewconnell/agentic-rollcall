---
rule: content-usage
description: Use when neither robots.txt nor the home page states a Content-Usage preference.
applies: Sites whose owner wants to state AI usage preferences in the IETF form. Others can accept the failure.
needs: decision
---

# Content-Usage preferences are stated

## Fix

1. Read the current drafts first, because the names can change. `draft-ietf-aipref-attach` says where the preference goes, and `draft-ietf-aipref-vocab` defines the labels.
1. Ask the owner for an answer for each use: `train-ai` (training AI models), `ai-use` (input to a generative model) and `search`. `y` allows and `n` disallows. A label left out states nothing.
1. Publish it in one of two places, or both:
   - a line in a group of `/robots.txt`, under `User-agent`;
   - a `Content-Usage` response header, set on the host, CDN or server.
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
curl -s https://example.com/robots.txt | grep -i '^content-usage:'
curl -sI https://example.com/ | grep -i '^content-usage:'
```

At least one command prints the preference the owner chose.

## What we did here

Not done here: the live site has no `Content-Usage` line in `robots.txt` and no such header.
