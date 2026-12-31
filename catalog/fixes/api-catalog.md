---
rule: api-catalog
description: Use when a scan finds no API catalog on a site that has one or more public APIs.
applies: Sites with a public API. A site without an API should accept the rule.
needs: files
---

# An API catalog is published

## Fix

1. List the site's public APIs, with the base address, the OpenAPI file, the documentation and the status page of each.
1. Write a linkset in JSON with one object per API. `anchor` is the base address, `service-desc` links to the machine-readable description, `service-doc` to the documentation and `status` to the status page. Leave out a relation that has no target.
1. Serve it at `/.well-known/api-catalog`, with no file extension, and with the content type `application/linkset+json`.
   - **Static host:** the missing extension usually gives the wrong content type. Set the type in the host's header settings, such as a `_headers` file. GitHub Pages has none.
   - **CDN or server:** add a route that returns the file with that type.
1. Answer a `HEAD` request to that address with a `Link` header that has `rel="api-catalog"`.

```json
{
  "linkset": [
    {
      "anchor": "https://api.example.com/v1/",
      "service-desc": [{ "href": "https://api.example.com/v1/openapi.json", "type": "application/json" }],
      "service-doc": [{ "href": "https://example.com/docs/api", "type": "text/html" }]
    }
  ]
}
```

## Check it worked

```sh
curl -sSfL -o /dev/null -w '%{content_type}\n' https://example.com/.well-known/api-catalog
curl -sSfL https://example.com/.well-known/api-catalog | jq -r '.linkset[]["service-desc"][]?.href' | xargs -n 1 curl -sSfL -o /dev/null -w '%{http_code}\n'
curl -sSfIL https://example.com/.well-known/api-catalog | grep -iE '^(HTTP/|link:)'
```

The first command prints `application/linkset+json`. The second prints 200 for each API description; without a `service-desc` in the file, skip it. The third prints, after the last `HTTP` line, a link with `rel="api-catalog"`.

## What we did here

Accepted. The site has no API. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.
