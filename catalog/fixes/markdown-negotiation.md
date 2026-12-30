---
rule: markdown-negotiation
description: Use when a site returns HTML to an agent that asks for text/markdown.
applies: Sites with pages worth reading, such as documentation and articles.
needs: server
---

# Pages are served as markdown on request

## Fix

1. Have markdown for every page. A build can write one beside each HTML file; a server can convert on request.
1. Return it when the `Accept` header of the request prefers `text/markdown`, at the same address as the HTML, with `Content-Type: text/markdown; charset=utf-8`.
   - **On Cloudflare:** Markdown for Agents converts the pages, on the plans that include it. Or use a Worker that picks the file.
   - **Server:** negotiate in middleware, before the route renders HTML.
   - **Static host with no functions:** it cannot choose by header. Put a Worker or an edge function in front of it.
1. Send `Vary: Accept` on both versions, so that a cache never gives markdown to a browser.
1. Return HTML when the header is missing or is `*/*`.

## Check it worked

```sh
curl -si -H 'Accept: text/markdown' https://example.com/ | grep -iE '^(content-type|vary):'
curl -si https://example.com/ | grep -i '^content-type:'
```

The first command prints `text/markdown` and `Vary: Accept`. The second prints `text/html`.

## What we did here

Not done yet. The site is on GitHub Pages, which ignores the `Accept` header. Each page links to its markdown version instead. This rule waits for a Worker ([#33](https://github.com/andrewconnell/agentic-rollcall/issues/33)). The steps above are not tested here.
