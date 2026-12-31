---
rule: markdown-size
description: Use when a markdown page is longer than 50,000 characters.
applies: Documentation sites with long markdown pages. An owner can accept it for a reference that must stay whole.
needs: content
---

# Markdown pages are a readable size

## Fix

1. Measure the reported files. Up to 50,000 characters pass, and more than 100,000 fail.
1. Find what makes a file long: many topics on one page, repeated navigation, inline data such as base64 images or large JSON, or every language variant of each example.
1. Remove from the markdown what is not content, in the converter or template.
1. Link large data as files of their own.
1. If the page is still long, split it by topic into pages that each make sense alone, at the source, so that HTML and markdown stay the same.
1. Keep a short page at the old address that links the parts, or redirect it. Link the parts to each other with full addresses.
1. Update the sitemap and `llms.txt`.

Do not cut content off to fit the limit.

## Check it worked

```sh
curl -sSfL -w '%{stderr}%{content_type}\n' https://example.com/guide/setup.md | LC_ALL=C.UTF-8 wc -m
```

It prints the type of the file, and 50000 or less. `curl` prints no error, and the type is not `text/html`, which means a web page in place of the file. Do the same for each new part.

## What we did here

Nothing to do: the longest page of the site, the home page, is about 7,000 characters of markdown.
