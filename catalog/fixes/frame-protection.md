---
rule: frame-protection
description: Use when any other site can show the pages of a site in a frame.
applies: Every site that serves HTML.
needs: headers
---

# The site controls who may frame its pages

## Fix

1. Ask the owner whether another site embeds these pages on purpose, such as a widget or a partner portal.
1. Add `frame-ancestors` to your Content-Security-Policy: `'none'` when nobody may embed the pages, `'self'` for the site alone, or a list of the hosts that may.
   - **Static host:** use its header settings, such as a `_headers` file on Cloudflare or Netlify, or `headers` in `vercel.json`. Such settings may not cover pages that a function or Worker generates; set the header in that code. GitHub Pages has no such setting: put a CDN or a Worker in front of it, or move the site.
   - **CDN:** add a rule that sets the header on every response.
   - **Server:** set it once, in the web server or in middleware, and not in each route.
1. Send `X-Frame-Options: DENY` or `SAMEORIGIN` as well, if old browsers matter. It cannot hold a list of hosts, so leave it out when you allow some.

A `<meta>` tag does not work for this. Browsers ignore `frame-ancestors` there.

## Check it worked

```sh
curl -sSfIL https://example.com/ | grep -iE '^HTTP/|frame-ancestors|^x-frame-options:'
```

It prints one or both after the last `HTTP` line. Then put the address in an `<iframe>` on another host: the browser must refuse to show it.

## What we did here

The site stays on GitHub Pages, and a Cloudflare Worker in front of it, shared with the sibling project sites, sends `X-Frame-Options: DENY` on every page ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)). The content policy has `frame-ancestors 'none'` too, but a browser ignores that while the policy is report-only.
