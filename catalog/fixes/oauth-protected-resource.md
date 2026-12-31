---
rule: oauth-protected-resource
description: Use when a scan finds no protected-resource document, or one that names the wrong resource.
applies: Sites with an API, an MCP server or another resource that needs an access token. A fully public site should accept the rule.
needs: server
---

# The protected-resource document names the right resource

## Fix

1. Take the exact address that clients call, such as `https://api.example.com/`. This is the resource identifier.
1. Serve JSON at `/.well-known/oauth-protected-resource` on the host of the resource. If the identifier ends in `/mcp`, for example, that path goes after the well-known part: `/.well-known/oauth-protected-resource/mcp`.
1. Set `resource` to the identifier, `authorization_servers` to a list with the issuer of each server whose tokens you take, and `scopes_supported` to the scopes that exist.
1. Answer a call without a token with status 401 and a `WWW-Authenticate: Bearer resource_metadata="<address of the document>"` header, so that a client finds the document from the resource itself.

A mismatch between `resource` and the called address is the usual fault. Check the scheme, the host, the path and the last slash.

## Check it worked

```sh
curl -sSfL https://api.example.com/.well-known/oauth-protected-resource | jq .resource
curl -sS -o /dev/null -D - https://api.example.com/ | grep -i '^www-authenticate:'
```

The first command prints the address that clients call. The second prints a header with the address of the document.

## What we did here

Accepted. Every file of the site is public, so there is no protected resource. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.
