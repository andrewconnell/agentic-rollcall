---
rule: missing-pages-return-404
description: Use when an address that does not exist answers with status 200 or another status that is not 404 or 410.
applies: Every site.
needs: server
---

# Missing pages return an error status

## Fix

1. Request an address that cannot exist, and note the status and any redirect. A redirect to the home page or to an error page that answers 200 also fails.
1. Find the rule that catches unknown paths, and make it answer 404. On a real single-page app, first give each known route its own HTML file, a rewrite to the app with status 200, or a Worker that knows the routes. Without that, every change below also makes valid addresses answer 404.
   - **Single-page app:** rewrite only the known routes, or render on the server.
   - **Netlify:** replace `/* /index.html 200` in `_redirects`. Serve a `404.html` file.
   - **Vercel:** narrow the `rewrites` in `vercel.json`, and add a `404.html` or a not-found page of the framework.
   - **Cloudflare:** Pages treats a site with no top-level `404.html` as a single-page app. Adding that file turns this fallback off. For Workers static assets, set `not_found_handling` to `404-page`.
   - **nginx:** `try_files $uri $uri/ =404;` with `error_page 404 /404.html;`. Name the error page by a path, not by a full address, which would redirect.
   - **Framework:** call its not-found function when a record does not exist, not only when a route does not match.
1. Keep the error page useful, with a link to the home page.

## Check it worked

```sh
curl -sSL -o /dev/null -w '%{http_code}\n' https://example.com/no-such-page-7f3a9c
curl -sSL -o /dev/null -w '%{http_code}\n' https://example.com/docs/setup
```

The first prints 404 or 410. The second, a real deep link of the site, still prints 200.

## What we did here

Nothing to do: a made-up address on the site got status 404.
