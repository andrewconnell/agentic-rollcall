---
rule: nosniff
description: Use when responses have no X-Content-Type-Options header.
applies: Every site.
needs: headers
---

# Content type sniffing is turned off

## Fix

1. Check that scripts and stylesheets are served with the correct content type. With this header, a browser refuses a script or stylesheet whose type is wrong.
1. Send `X-Content-Type-Options: nosniff` on every response, not only on HTML.
   - **Static host:** use its header settings, such as a `_headers` file on Cloudflare or Netlify, or `headers` in `vercel.json`. Such settings may not cover pages that a function or Worker generates; set the header in that code. GitHub Pages has no such setting: put a CDN or a Worker in front of it, or move the site.
   - **CDN:** add a rule that sets the header on every response.
   - **Server:** set it once, in the web server or in middleware, and not in each route.

## Check it worked

```sh
curl -sSfIL https://example.com/ | grep -iE '^(HTTP/|x-content-type-options:)'
```

It prints `nosniff` after the last `HTTP` line. Repeat it for one script and one stylesheet, and load a page to see that both still apply.

## What we did here

Cloudflare sends the header on every response, from the same domain-wide setting as HSTS. The site stays on GitHub Pages, and its DNS record now goes through Cloudflare ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)). GitHub Pages already sent the right `Content-Type` for the scripts and styles, so nothing else changed.
