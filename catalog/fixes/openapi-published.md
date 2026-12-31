---
rule: openapi-published
description: Use when a site has an HTTP API and no OpenAPI document at a public address.
applies: Sites with an API that others may call. A site without one should accept or exclude the rule, and so can one whose API is private.
needs: files
---

# An OpenAPI document is published

## Fix

1. Ask the owner whether the API is meant for others. If it is internal, or if there is none, publish nothing and accept or exclude the rule. If only a stale link makes the site look as if it had an API, correct that link.
1. Look for a document that exists: a file named `openapi` or `swagger` in the repository, or an address that the framework serves, such as `/openapi.json` or `/v3/api-docs`. If somebody turned it off or closed it, that can be on purpose: it stays closed unless the owner says otherwise. Ask before you open it, and do steps 4 and 5 first.
1. If there is none, generate it from the code where the framework or an official plugin can. Write it by hand only for a small API, and then test it against the API in the build.
1. Describe only operations that the API really has. Set `servers` to the public address of the API, not to `localhost` or a staging host.
1. Leave out admin, debug and internal operations, and look for internal host names, real customer data and keys in the examples. The document is public. Describe the sign-in in `securitySchemes`, with no real token. Leaving an operation out does not protect it: tell the owner about each one that is open and should not be.
1. When the owner agrees that it is public, publish it as `/openapi.json`, readable without a sign-in, even when the API itself needs one. Prefer JSON to YAML: some clients read JSON only. If the framework can also serve a page that sends test requests, leave that page off unless the owner wants it.
1. Link it where agents look: with `service-desc` in `/.well-known/api-catalog`, in the API documentation, and in `llms.txt` if the site has one. A response header `Link: </openapi.json>; rel="service-desc"` works too.

## Check it worked

```sh
curl -sSfL https://example.com/openapi.json | jq '{
  openapi, title: .info.title, servers: [.servers[]?.url],
  operations: [.paths // {} | to_entries[] | .key as $p | .value | keys[]
    | select(IN("get","put","post","delete","options","head","patch","trace","query")) | "\(.) \($p)"]}'
```

It prints the version, the title, the public server and each operation. The owner reads the list and finds no internal one. A parse error means that the address gives a web page or YAML. Then open the API documentation and follow its link to the file.

## What we did here

Not done here: the project site is static files and has no API to describe. The steps above are not tested here.
