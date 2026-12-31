---
rule: oauth-chain-complete
description: Use when the authorization server that a site names has no metadata, or metadata without its endpoints, S256 or scopes.
applies: Sites whose API or MCP server asks for an OAuth sign-in. A site without one can accept or exclude the rule.
needs: server
---

# OAuth metadata is complete enough to sign in

## Fix

1. Ask the owner which authorization server the API uses. If there is none, publish no OAuth metadata, and propose to remove any that exists.
1. The API's protected resource metadata lists issuers in `authorization_servers`. It is at `/.well-known/oauth-protected-resource`, followed by the path of the API if it has one, such as `/.well-known/oauth-protected-resource/mcp`. The `resource_metadata` of a 401 answer names it too. Each issuer must be the exact `issuer` that the server states about itself.
1. Find the metadata of each issuer. For `https://auth.example.com` it is at `/.well-known/oauth-authorization-server` or `/.well-known/openid-configuration` on that host. For an issuer with a path, such as `/tenant`, that is `/.well-known/oauth-authorization-server/tenant`, `/.well-known/openid-configuration/tenant` or `/tenant/.well-known/openid-configuration`.
1. If a provider runs the server, correct the issuer that you name. If a setting of the provider is wrong, tell the owner which one. The owner changes it. Do not serve a copy of its metadata from your site.
1. If you run the server, turn on the metadata of its library. It needs:
   - `issuer`, equal to the address that you started from, and `https` in every address
   - `token_endpoint`, unless every grant is implicit
   - `authorization_endpoint`, when a grant uses it, such as `authorization_code`
   - `response_types_supported`, and `grant_types_supported` with the grants that are really on
1. With `authorization_code`, state `"code_challenge_methods_supported": ["S256"]` only when the server checks the `code_verifier` and refuses a wrong one. If it does not, PKCE support comes first, and the owner decides. An MCP client has to turn away a server without it.
1. List in `scopes_supported` the scopes that a client may ask for and that exist. Leave out internal ones. Do not add or widen a scope for this.

Change only what the metadata says. Do not create a client, a key or an account, turn on open client registration, or relax a sign-in check. Metadata is public: no secret goes in it.

## Check it worked

Use the host of the API in the first command, with its path, if any, at the end. In the second, use the issuer that the first one prints. On 404, try the other addresses of step 3. One that answers is enough:

```sh
curl -sSfL https://api.example.com/.well-known/oauth-protected-resource | jq '{resource, authorization_servers, scopes_supported}'
curl -sSfL https://auth.example.com/.well-known/oauth-authorization-server | jq '{issuer, authorization_endpoint, token_endpoint, grant_types_supported, code_challenge_methods_supported, scopes_supported}'
```

`issuer` equals the entry in `authorization_servers`, letter for letter. The endpoints start with `https://`. `S256` is listed when the code grant is on, and one of the two documents lists scopes.

## What we did here

Not done here: the site has no sign-in and no API, so there is no chain to follow. The steps above are not tested here.
