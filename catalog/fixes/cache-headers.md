---
rule: cache-headers
description: Use when pages or llms.txt may be served from a cache long after they change, or send no caching headers.
applies: Every site.
needs: headers
---

# Cache headers let updates through

## Fix

1. Read the `Cache-Control`, `Expires`, `ETag` and `Last-Modified` headers of a page and of `/llms.txt`.
1. For HTML, markdown and `llms.txt`, allow a copy for at most one hour, or make the cache ask again each time with `no-cache`. Send an `ETag` or `Last-Modified` header.
1. Give a long lifetime only to files whose name changes with their content, such as `app.3f9c2a.js`.
1. Set the headers where the site is served:
   - **Netlify or Cloudflare:** the `_headers` file, as below. Rules that match the same path are combined, so do not let two rules set this header.
   - **Vercel:** `headers` in `vercel.json`.
   - **nginx or Apache:** `add_header` or `Header set` for each kind of file. In nginx, an `add_header` in a `location` drops those inherited from the `server` block, such as security headers. Repeat them there, or use `add_header_inherit merge` (1.29.3 and later).
   - **CDN:** its cache rules. An `s-maxage` above 86400 also gives a warning.
   - **GitHub Pages:** it sends `max-age=600`, which already passes.

```text
/llms.txt
  Cache-Control: public, max-age=300

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

## Check it worked

```sh
curl -sSIL https://example.com/ | grep -iE '^(cache-control|expires|etag|last-modified):'
curl -sSIL https://example.com/llms.txt | grep -iE '^(cache-control|expires|etag|last-modified):'
```

In the last block of headers, each shows `max-age` of 3600 or less or `no-cache`, and a validator.

## What we did here

Nothing to do: GitHub Pages sends the home page and `llms.txt` with `max-age=600`, an `ETag` and `Last-Modified`.
