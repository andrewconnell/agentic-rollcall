---
rule: referrer-policy
description: Use when responses do not say how much of a page address a followed link passes on.
applies: Every site that serves HTML.
needs: headers
---

# A Referrer-Policy is set

## Fix

1. Send `Referrer-Policy: strict-origin-when-cross-origin` on every HTML response. Other sites then see only your domain, and your own pages still see the full address.
   - **Static host:** use its header settings, such as a `_headers` file on Cloudflare or Netlify, or `headers` in `vercel.json`. Such settings may not cover pages that a function or Worker generates; set the header in that code. GitHub Pages has no such setting: put a CDN or a Worker in front of it, or move the site.
   - **CDN:** add a rule that sets the header on every response.
   - **Server:** set it once, in the web server or in middleware, and not in each route.
1. Choose `same-origin` or `no-referrer` instead when the addresses themselves are private. Check affiliate links and analytics afterwards, because both can depend on the referrer.

When you cannot set headers, `<meta name="referrer" content="strict-origin-when-cross-origin">` has the same effect in a browser, but a scan of the headers still fails.

## Check it worked

```sh
curl -sSfIL https://example.com/ | grep -iE '^(HTTP/|referrer-policy:)'
```

It prints the policy that you chose after the last `HTTP` line.

## What we did here

The site stays on GitHub Pages, and a Cloudflare Worker in front of it, shared with the sibling project sites, sends `strict-origin-when-cross-origin` with every page and its markdown ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)).
