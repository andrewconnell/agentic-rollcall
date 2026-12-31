---
rule: redirects-are-simple
description: Use when a moved page sends the reader on with a script or a meta refresh, or redirects to another hostname.
applies: Sites with moved or renamed pages. An owner can accept the warning after a move to a new domain.
needs: server
---

# A moved page answers with a simple redirect

## Fix

1. For each reported address, find how it redirects: a `<meta http-equiv="refresh">` element, a script that sets `location`, or a server redirect to another host.
1. Replace a script or meta refresh with a redirect from the server, status 301 (permanent) or 302 (temporary):
   - **Netlify or Cloudflare:** a line such as `/old/ /new/ 301` in the `_redirects` file. On Netlify a file at the old path wins over the rule: delete the old page in the same deploy, or write `301!`.
   - **Vercel:** `redirects` in `vercel.json`.
   - **nginx:** `location = /old/ { return 301 /new/; }`
   - **Apache:** `RedirectMatch 301 ^/old/$ /new/`. A plain `Redirect` also moves every path under the old one.
   - **Framework:** its redirects setting. Check that a static export does not turn it into a meta refresh.
   - **GitHub Pages:** it cannot send a redirect of your choice. Put a CDN or a Worker in front of it, or change the links to the new address and accept the rule for the old one.
1. Delete the old page or script in the same change.
1. Point internal links, the sitemap and `llms.txt` at the new address.
1. Keep a redirect on the same hostname where you can. A redirect between a bare domain and `www` is fine. A redirect to a new domain is right when the site moved: the owner accepts the warning.

## Check it worked

```sh
curl -sSI https://example.com/old/ | grep -iE '^(HTTP|location)'
```

It shows a 3xx status and a `location` with the new address, and no script has to run.

## What we did here

Nothing to do: the site has no moved pages. An address without its final slash, such as `/about`, gets a 301 from GitHub Pages.
