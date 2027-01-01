---
rule: content-security-policy
description: Use when responses have no Content-Security-Policy header.
applies: Every site that serves HTML.
needs: headers
---

# A Content-Security-Policy is set

## Fix

1. List what the pages load: scripts, styles, fonts, images, frames and calls to other hosts, analytics included.
1. Write a policy that allows only those. Start from `default-src 'self'; object-src 'none'; base-uri 'self'` and add one directive per kind of resource.
1. Allow inline scripts by hash or by a nonce that is new for each response. Do not add `'unsafe-inline'` to `script-src`: it removes most of the protection. A static site can use hashes that its build computes.
1. Send it first as `Content-Security-Policy-Report-Only`, and use every page while the console is open. The console does not show what `frame-ancestors` would block on other people's sites, so ask the owner who embeds the pages before you add it.
   - **Static host:** use its header settings, such as a `_headers` file on Cloudflare or Netlify, or `headers` in `vercel.json`. Such settings may not cover pages that a function or Worker generates; set the header in that code. GitHub Pages has no such setting: put a CDN or a Worker in front of it, or move the site.
   - **CDN:** add a rule that sets the header on every response.
   - **Server:** set it once, in the web server or in middleware, and not in each route.
1. Rename the header to `Content-Security-Policy` when the console stays clean.

## Check it worked

```sh
curl -sSfIL https://example.com/ | grep -iE '^(HTTP/|content-security-policy:)'
```

It prints the policy after the last `HTTP` line. Open each kind of page: the browser console shows no blocked resource, and analytics, fonts and embeds still work.

## What we did here

The site stays on GitHub Pages, and a Cloudflare Worker in front of it, shared with the sibling project sites, sends the policy ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)). It is report-only for now, so the rule gives a warning. The Worker makes a new nonce for each response and puts it on every script, so an inline script can change without a change to the policy. The analytics hosts are listed by name. Violations are reported to an address of our own, and the policy is enforced once the reports are clean.
