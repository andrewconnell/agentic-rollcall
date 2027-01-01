---
rule: link-headers
description: Use when page responses have no Link header that names the files a site publishes for agents.
applies: Sites that publish at least one such file, such as a markdown version, an API catalog or an AI catalog.
needs: headers
---

# Responses carry Link headers for agents

## Fix

1. List the files that exist. Each becomes one link with a registered relation: `alternate` with `type="text/markdown"` for the markdown version of the page, `api-catalog` for the API catalog, `service-doc` for documentation, `describedby` for `llms.txt`.
1. Send them in the `Link` header of each HTML response, as in the example below.
   - **Static host:** use its header settings, such as a `_headers` file on Cloudflare or Netlify, or `headers` in `vercel.json`. Such settings may not cover pages that a function or Worker generates; set the header in that code. GitHub Pages has no such setting: put a CDN or a Worker in front of it, or move the site.
   - **CDN:** add a rule that sets the header on every response.
   - **Server:** set it once, in the web server or in middleware, and not in each route.
1. The markdown link differs per page, so build it from the path of the request. The other links are the same everywhere.
1. Keep the matching `<link>` tags in the HTML, for agents that read only the page.

```http
Link: </index.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/plain"
```

## Check it worked

```sh
curl -sSfIL https://example.com/ | grep -iE '^(HTTP/|link:)'
```

It prints each link after the last `HTTP` line. Every address in it answers 200.

## What we did here

The site stays on GitHub Pages, and a Cloudflare Worker in front of it, shared with the sibling project sites, sends the header on every page ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)). It links to the page's own markdown, to `llms.txt` and to the AI catalog. The Worker builds the markdown link from the path of the request. The `<link>` tags stay in the HTML.
