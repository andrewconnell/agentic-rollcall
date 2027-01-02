---
rule: hsts
description: Use when responses have no Strict-Transport-Security header, or one with a short period.
applies: Every site that is served over HTTPS.
needs: headers
---

# HSTS is enabled

## Fix

1. Check that every address of the site works over HTTPS, and that `http://` redirects to it.
1. Send `Strict-Transport-Security: max-age=300` on every HTTPS response, and look for anything that breaks.
   - **Static host:** use its header settings, such as a `_headers` file on Cloudflare or Netlify, or `headers` in `vercel.json`. Such settings may not cover pages that a function or Worker generates; set the header in that code. GitHub Pages has no such setting: put a CDN or a Worker in front of it, or move the site.
   - **CDN:** add a rule that sets the header on every response.
   - **Server:** set it once, in the web server or in middleware, and not in each route.
1. Raise `max-age` to `31536000`, one year.
1. Add `includeSubDomains` only when every subdomain has HTTPS, internal ones too. Leave `preload` to the owner: a domain takes months to leave the preload list.

Browsers remember this header. A site that later loses HTTPS stays out of reach until the period ends.

## Check it worked

```sh
curl -sSfIL https://example.com/ | grep -iE '^(HTTP/|strict-transport-security:)'
```

After the last `HTTP` line it prints the header, with a `max-age` of at least 31536000.

## What we did here

Cloudflare sends the header. The site stays on GitHub Pages, and its DNS record now goes through Cloudflare ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)), where the domain already sent `max-age=31536000` for its other sites. So we skipped the short period in step 2, and checked HTTPS through Cloudflare before the switch instead. `includeSubDomains` and `preload` stay off, because some subdomains belong to other services. One scanner warns about the missing `includeSubDomains`. We accepted that warning, pinned to its message ([#80](https://github.com/andrewconnell/agentic-rollcall/pull/80)).
