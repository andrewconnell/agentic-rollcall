---
rule: mcp-server-card
description: Use when a scan finds no card for the MCP server of a site.
applies: Sites that run a remote MCP server. A site without one should accept the rule.
needs: server
---

# MCP servers have a published card

## Fix

1. Write a server card in JSON: what the server is called, its version, what it does, and the address and transport of its remote endpoint. The schema is in the server card extension of MCP. It requires `$schema`, and a `name` in reverse-domain form with one slash, such as `com.example/weather`. Leave the tools out: a client asks the live server for those.
1. Serve the card at the server's own address followed by `/server-card`, such as `https://example.com/mcp/server-card`. Use the content type `application/mcp-server-card+json`. Send `Access-Control-Allow-Origin: *` for the card only, not for the endpoint. The card must be readable without a token. If the endpoint asks for sign-in, exempt this one exact path, for GET only. Everything else under the endpoint keeps its check.
1. Add an entry to `/.well-known/ai-catalog.json` with an `identifier`, the `type` `application/mcp-server-card+json` and the address of the card as `url`, so that a client that knows only the domain can find it.
1. Take the name and version in the card from the same source as the server's own answers, so that the two stay equal. If the server reports its name in another form, change it there too.

## Check it worked

```sh
curl -sSfL https://example.com/mcp/server-card | jq '.name, .version'
curl -sSfL https://example.com/.well-known/ai-catalog.json | jq -r '.entries[].url'
```

The first command prints the name and version that the running server reports. The second lists the address of the card.

## What we did here

Accepted. The project has no MCP server. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.
