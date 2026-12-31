---
rule: llms-txt-links-markdown
description: Use when a link in llms.txt on the site opens an HTML page where its markdown version should be.
applies: Documentation sites that publish llms.txt.
needs: files
---

# llms.txt leads to markdown, not HTML

## Fix

1. Request each link of the live file and note the `content-type` of the answer.
1. Make sure that markdown versions exist before you change any link. A new extension on an address that serves nothing breaks the link.
1. If there are none, produce them:
   - **Static site generator:** a plugin or build step that writes a `.md` file beside each page from its source.
   - **Server or framework:** a route for the `.md` address, or a markdown answer to `Accept: text/markdown`.
1. Point the links at the markdown addresses, in the generator of `llms.txt` if it has one.
1. Serve the files as `text/markdown; charset=utf-8`, set in the host's header or MIME type settings, or in the route.
1. Open some results. Each must be the markdown of that page, not an HTML page under a `.md` name.

At least 90 percent of the tested links on the site must give markdown to pass. Links to other sites do not count.

## Check it worked

```sh
curl -sSfL https://example.com/llms.txt | grep -oE '\]\(https?://[^) ]+' | cut -c3- |
  while read -r url; do
    got=$(curl -sSL -o /dev/null -H 'Accept: text/markdown' -w '%{http_code} %{content_type}' "$url"); echo "$got $url"
  done
```

There is a line for each full address in the file. The links on the site print 200 and `text/markdown`.

## What we did here

Nothing to do: each link on the site in the live file is an `index.md` address that answers `text/markdown`.
