---
rule: markdown-urls
description: Use when an agent cannot get a markdown version of a page by changing its address.
applies: Content and documentation sites. An owner can accept the failure for pages with little to read.
needs: files
---

# Pages have a markdown address

## Fix

1. Find how pages are built: from markdown or MDX sources, from a CMS, or from templates alone.
1. Publish a markdown version of each page at an address derived from the page address:
   - `/guide/setup` at `/guide/setup.md` or `/guide/setup/index.md`;
   - `/guide/` at `/guide/index.md`;
   - `/guide/setup.html` at `/guide/setup.md` or `/guide/setup.html.md`.
1. Generate the files from the page source:
   - **Static site generator:** a plugin or a build step that writes the files into the output folder.
   - **Server, framework or CMS:** a route that returns the markdown of the record.
1. Serve them as `text/markdown; charset=utf-8` with status 200. An address that does not exist must answer 404, not the HTML app.
1. Point to each one from its page with `<link rel="alternate" type="text/markdown" href="/guide/setup.md">`. A link to some other address form alone gives a warning.

See https://llmstxt.org/.

## Check it worked

```sh
curl -sSL -o /dev/null -w '%{http_code} %{content_type}\n' https://example.com/guide/setup.md
```

It prints `200 text/markdown`, with or without a charset. Try one page of each template, the home page at `/index.md` too.

## What we did here

Nothing to do: each page of the site has an `index.md` under its address, served as `text/markdown`.
