---
rule: oauth-server-metadata
description: Use when a scan finds no OAuth or OpenID Connect metadata on a site.
applies: Sites that run an OAuth or OpenID Connect server of their own. A site without sign-in should accept the rule.
needs: server
---

# OAuth server metadata is published

## Fix

1. Find out whether the site issues its own tokens. If a provider such as Auth0, Entra ID or WorkOS does, the provider already publishes the document at its own issuer address; the site then needs `/.well-known/oauth-protected-resource` that names this issuer, not a copy of the document.
1. If the site is the issuer, turn on the metadata endpoint of its OAuth library. Most have one.
1. If the library has none, serve JSON at `/.well-known/oauth-authorization-server`, or at `/.well-known/openid-configuration` for OpenID Connect. Give `issuer`, `authorization_endpoint`, `token_endpoint`, `jwks_uri`, `response_types_supported`, `grant_types_supported` and `code_challenge_methods_supported` the values that the server really uses. OpenID Connect also requires `subject_types_supported` and `id_token_signing_alg_values_supported`.
1. For an issuer with a path, `https://example.com/tenant` for example, the two standards differ: OAuth clients look at `/.well-known/oauth-authorization-server/tenant`, and OpenID Connect clients at `/tenant/.well-known/openid-configuration`.
1. Make `issuer` equal, character for character, to the `iss` value in the tokens.

Never publish this file for a site that has no authorization server. An agent would try to sign in at addresses that do not exist.

## Check it worked

On 404 or a web page, ask `/.well-known/openid-configuration` instead or, for an issuer with a path, the two addresses of the step about it. One that answers is enough.

```sh
curl -sSfL https://example.com/.well-known/oauth-authorization-server | jq '.issuer, .token_endpoint'
```

It prints the issuer that is in the address you called, and a token endpoint that answers.

## What we did here

Accepted. The site has no sign-in, so there is no OAuth server to describe. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.
