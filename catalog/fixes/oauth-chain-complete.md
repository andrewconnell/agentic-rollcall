---
rule: oauth-chain-complete
description: Use when the authorization server that a site names has no metadata, or metadata without its endpoints, S256 or scopes.
applies: Sites whose API or MCP server asks for an OAuth sign-in. A site without one can accept or exclude the rule.
needs: server
---

# OAuth metadata is complete enough to sign in

## Fix

1. Ask the owner which authorization server the API uses. If there is none, publish no OAuth metadata, and propose to remove a document that names one.
1. Follow the chain as a client does. The API's `/.well-known/oauth-protected-resource` lists issuers in `authorization_servers`. Each must be the exact `issuer` that the server states about itself.
1. Find the metadata of each issuer. For `https://auth.example.com` it is at `/.well-known/oauth-authorization-server` or `/.well-known/openid-configuration` on that host. For an issuer with a path, such as `/tenant`, the path goes after the first, and before or after the second.
1. If a provider runs the server, correct its settings or the issuer that you name. Do not serve a copy of its metadata from your site.
1. If you run the server, turn on the metadata of its library. It needs:
   - `issuer`, equal to the address that you started from
   - `token_endpoint`, unless the server has only the implicit grant
   - `authorization_endpoint`, when a grant uses it, such as `authorization_code`
   - `response_types_supported`, and `grant_types_supported` with the grants that are really on. Without that list, a client assumes `authorization_code` and `implicit`.
1. With `authorization_code`, state `"code_challenge_methods_supported": ["S256"]` only when the server checks the `code_verifier` and refuses a wrong one. Look in its code or settings. If it does not, supporting PKCE comes first, and the owner decides on it. MCP clients must refuse a server without this statement.
1. List in `scopes_supported` the scopes that a client may ask for and that exist. Leave out internal ones. Do not add or widen a scope for this.
1. Use `https` for every address.

Change only what the metadata says. Do not create a client, a key or an account, turn on open client registration, or relax a sign-in check. A metadata document is public: no secret goes in it.

## Check it worked

Use the host of the API in the first command. In the second, use the issuer that the first one prints:

```sh
curl -sSfL https://api.example.com/.well-known/oauth-protected-resource | jq '{resource, authorization_servers, scopes_supported}'
curl -sSfL https://auth.example.com/.well-known/oauth-authorization-server | jq '{issuer, authorization_endpoint, token_endpoint, grant_types_supported, code_challenge_methods_supported, scopes_supported}'
```

`issuer` equals the entry in `authorization_servers`, letter for letter. The endpoints that the grants need start with `https://`. `S256` is listed when the code grant is on, and one of the two documents lists scopes. The owner then signs in once with a client of their own.

## What we did here

Not done here: the site has no sign-in and no API, so there is no chain to follow. The steps above are not tested here.
