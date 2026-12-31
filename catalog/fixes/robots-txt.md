---
rule: robots-txt
description: Use when /robots.txt is missing, is an HTML page, or has no User-agent line.
applies: Every public site.
needs: files
---

# robots.txt is served

## Fix

1. Request `/robots.txt` on each host name of the site. Note the status, the `Content-Type` and the body.
1. Find what should serve it: a file in the folder for static files (often `public/`, `static/` or the web root), a route or metadata file of the framework, a CMS or SEO plugin, or a CDN setting.
1. Publish a UTF-8 text file at the root, served as `text/plain` with status 200. This one blocks nothing:

```text
User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```

1. Keep the `Sitemap` line only if that sitemap exists, with its full address.
1. Add `Disallow` lines only for paths that the owner wants crawlers to leave alone. Do not copy rules from another site.
1. If an app answers every unknown path with `index.html`, serve the real file before that rewrite.

`robots.txt` is a request to crawlers, not access control. It is public, so do not list secret paths in it.

## Check it worked

```sh
curl -sSL -D - https://example.com/robots.txt
```

The status is 200, `content-type` starts with `text/plain`, and the body has a `User-agent:` line and no HTML.

## What we did here

Nothing to do: the live site serves `/robots.txt` as `text/plain` with a group for all agents and a `Sitemap` line.
