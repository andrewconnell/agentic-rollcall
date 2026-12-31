---
rule: indexing-allowed
description: Use when a public page carries noindex, none, nosnippet or max-snippet 0.
applies: Public pages. An owner can accept the failure for a page that is hidden from search on purpose.
needs: content
---

# Pages allow indexing and snippets

## Fix

1. Find where the directive is. There are two places, so look at both:
   - a meta element in the HTML, `<meta name="robots" content="noindex">`, also with the name of a crawler such as `googlebot` or `bingbot`;
   - an `X-Robots-Tag` response header.
1. Ask the owner about pages that look hidden on purpose, such as internal search results, thank-you pages and drafts. Leave the directive on those.
1. Look for a staging setting that reached production: an environment variable, a "discourage search engines" option in a CMS, or a preview address. Some hosts add `X-Robots-Tag: noindex` to preview deployments only. Then scan the production address.
1. Remove the directive at its source:
   - **HTML:** the head component or layout of the framework, the SEO plugin, or the front matter of the page.
   - **Header:** the header settings of the host (`_headers`, `vercel.json`), a CDN rule, `add_header` or `Header set` on the server, or middleware.
1. Keep other values, such as `max-snippet:-1` or `noarchive`.

## Check it worked

```sh
curl -sSfIL https://example.com/ | grep -i '^x-robots-tag'
curl -sSfL https://example.com/ | tr '\n' ' ' | grep -ioE '<meta[^>]*(robots|googlebot|bingbot)[^>]*>'
```

No line holds `noindex`, `none`, `nosnippet` or `max-snippet:0`. No output passes only when `curl` prints no error.

## What we did here

Nothing to do: the home page has `<meta name="robots" content="index, follow" />` and no `X-Robots-Tag` header.
