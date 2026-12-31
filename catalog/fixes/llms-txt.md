---
rule: llms-txt
description: Use when /llms.txt is missing, empty or an HTML page.
applies: Sites with content that agents would look up. An owner can accept the failure for a site with nothing to index.
needs: files
---

# llms.txt is published

## Fix

1. Request `/llms.txt`. An HTML answer often comes from an app that returns `index.html` for unknown paths.
1. List the pages the site really has, from its sitemap, navigation or content folder. Choose the most useful ones. Do not describe pages or features that do not exist.
1. Write a UTF-8 markdown file: one `#` title, a `>` summary, then `##` sections that list links. Use full addresses.

```markdown
# Example Widgets

> Documentation for the Example Widgets library.

## Guides

- [Install](https://example.com/docs/install.md): requirements and setup
```

1. Publish it at the root with status 200. Put it in the folder for static files (often `public/` or `static/`), or serve it from a route. If the site is not built here, say where the file must go.
1. Where pages change often, generate the file in the build from page titles and descriptions, so that it stays true.

See https://llmstxt.org/ for the format.

## Check it worked

```sh
curl -sSL -D - https://example.com/llms.txt
```

The status is 200, `content-type` is `text/plain` or `text/markdown`, and the body is the markdown file.

## What we did here

Nothing to do: the live site serves `/llms.txt`.
