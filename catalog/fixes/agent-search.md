---
rule: agent-search
description: Use when a scan finds no search endpoint for agents on a site.
applies: Sites with enough pages that search helps, such as documentation, shops and blogs. A site of a few pages can accept the rule.
needs: server
---

# Agents can search the site

## Fix

1. Pick what may be searched: only pages that are already public.
1. Provide `/.well-known/search?q=<words>`. It returns the matching passages of the site, with the address of each page, as markdown.
   - **On Cloudflare:** turn on Search for Agents for the domain. It indexes the site and answers at this address. It is billed as AI Search, so ask the owner first.
   - **Own server:** route the address to the search that the site already has, and write its results as markdown.
   - **Static host with no functions:** it cannot answer a query. Put a function or a proxy in front of it, or accept the rule.
1. Limit the number of calls per client.

## Check it worked

```sh
curl -sSfL 'https://example.com/.well-known/search?q=pricing' | sed -n 1,10p
```

It prints passages about the word, with links to pages of the site. Repeat it with a word that is on one deep page only.

## What we did here

Accepted. The site is static files on GitHub Pages, which cannot answer a query. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.
