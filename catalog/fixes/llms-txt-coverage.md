---
rule: llms-txt-coverage
description: Use when pages of the sitemap, above all documentation, cannot be found through llms.txt.
applies: Documentation sites with a sitemap and llms.txt. An owner who lists only chosen pages can accept the result.
needs: files
---

# llms.txt covers the site

## Fix

1. Compare the pages of the sitemap with the links of `llms.txt` and of the `llms.txt` and `llms-<name>.txt` files it links.
1. Sort what is missing. Add documentation and reference pages. Leave out what is not meant for readers, such as sign-in, cart, search and tag pages. Blog posts, pricing and legal texts are not counted.
1. Generate the list from the same source as the sitemap, so that new pages appear in both.
1. If the file grows past 50,000 characters, move lists into section files and link them from `/llms.txt`. Pages in a linked file count.
1. If the sitemap holds pages that should not be public, fix the sitemap instead.

At least 95 percent of the counted pages must be listed to pass. Translations and versions of a page count as one.

## Check it worked

In bash, this prints the sitemap pages that the root file does not list:

```bash
comm -23 <(curl -sSfL -w '%{stderr}%{content_type}\n' https://example.com/sitemap.xml | grep -oE '<loc>[^<]+' | cut -c6- | sed 's#/$##' | sort -u) \
  <(curl -sSfL -w '%{stderr}%{content_type}\n' https://example.com/llms.txt | grep -oE 'https?://[^) ]+' | sed -E 's#(index)?\.md$##; s#/$##' | sort -u)
```

It prints the types of the two files, then only pages left out on purpose, or not counted, such as blog posts. `curl` prints no error, and neither type is `text/html`, which means a web page in place of the file. For a sitemap index or section files, run it on each of them.

## What we did here

Nothing to do: the live sitemap has four pages, and `llms.txt` links the markdown version of each one.
