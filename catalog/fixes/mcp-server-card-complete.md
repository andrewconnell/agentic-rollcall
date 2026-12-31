---
rule: mcp-server-card-complete
description: Use when the card of an MCP server lacks its name, endpoint, version, description or how to sign in.
applies: Sites that publish a card for a remote MCP server. A site without a server needs no card.
needs: files
---

# The MCP server card is complete

## Fix

1. Check that the server in the card exists and answers. If it does not, remove the card and its entry in the AI catalog instead of completing it.
1. Read the current schema at https://github.com/modelcontextprotocol/experimental-ext-server-card. The proposal is accepted, but its repository is still marked experimental, so names can change. Keep the `$schema` value below, even though that address answered 404 in December 2026: the schema requires it.
1. Fill the fields from the server's own code and settings:

   ```json
   {
     "$schema": "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
     "name": "com.example/weather",
     "version": "1.4.0",
     "description": "Forecasts and weather warnings for a place.",
     "remotes": [{ "type": "streamable-http", "url": "https://example.com/mcp" }]
   }
   ```

   - `name` is your domain in reverse, one slash, and a name for the server.
   - `version` is one exact version, not a range.
   - `description` says what a user can do with it, in at most 100 characters.
   - `url` is the public address of the endpoint. The home page, a page of documentation or an internal host is wrong here.
1. Do not list the tools or capabilities. This version of the card leaves them out, and a client asks the server for them.
1. Say how to sign in when the server needs it. For OAuth, the server's 401 answer names its metadata in `WWW-Authenticate` with `resource_metadata`. For a key in a header, describe the header in `headers` of the remote, with its `name`, a `description`, `isRequired` and `isSecret`. Never put a real key, token or internal address in the card: it is public.
1. Take `name`, `version` and `description` from one source in the build, so that the card and the server cannot differ. When they do, clients trust the server.
1. Serve the card as `application/mcp-server-card+json` without a sign-in, at the endpoint's address plus `/server-card`, and list it in `/.well-known/ai-catalog.json`. If the endpoint asks for sign-in, exempt this one exact path, for GET only. Everything else under the endpoint keeps its check.
1. Send `Access-Control-Allow-Origin: *` for the card only, because it is public. Do not add it to the endpoint.

## Check it worked

```sh
curl -sSfL https://example.com/mcp/server-card | jq -e '
  {name, version, description, endpoint: .remotes[0].url},
  if ([.name, .version, .description, .remotes[0].url] | all(type == "string" and . != ""))
  then "complete" else error("a field is missing") end'
```

It prints the four values and `"complete"`. Compare the name and version with those in the server's code. If the card describes a header, look that no field holds a real key.

## What we did here

Not done here: the project has no MCP server, so there is no card. The steps above are not tested here.
