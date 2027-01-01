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
   - **On Cloudflare:** Markdown for Agents converts the pages, on the plans that include it. It also adds a `Content-Signal` header that permits AI training, unless your server sends its own, so ask the owner first. Or use a Worker that picks the file.
   - **Server:** negotiate in middleware, before the route renders HTML.
   - **Static host with no functions:** it cannot choose by header. Put a Worker or an edge function in front of it.
1. Send `Vary: Accept` on both versions, so that a cache keeps them apart. Check that your CDN honors it. Cloudflare ignores it for cached pages until a cache rule turns it on, and could then give markdown to a browser. If you cannot turn it on, do not cache these pages there.
1. Return HTML when the header is missing or is `*/*`.

## Check it worked

```sh
curl -sSfL -o /dev/null -D - -H 'Accept: text/markdown' https://example.com/ | grep -iE '^(HTTP/|content-type:|vary:)'
curl -sSfL -o /dev/null -D - https://example.com/ | grep -iE '^(HTTP/|content-type:|vary:)'
```

After the last `HTTP` line, the first command prints `text/markdown` and `Vary: Accept`. The second prints `text/html` and `Vary: Accept`. Run both twice, in both orders, so that a cached answer shows up.

## What we did here

The site stays on GitHub Pages, and a Cloudflare Worker in front of it, shared with the sibling project sites, reads the `Accept` header ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)). When the client prefers `text/markdown`, it returns the `index.md` that the build writes beside each page, and it returns HTML when there is none. Both versions send `Vary: Accept`. The HTML is sent with `Cache-Control: private, no-cache`.
