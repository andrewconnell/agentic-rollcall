---
rule: personal-agent-protocol
description: Use when a scan finds no discovery file for personal agents on a site.
applies: Companies whose customers have accounts, orders or bookings that a personal agent could handle. Other sites can accept the rule.
needs: decision
---

# Personal agents get a discovery file

## Fix

Support for this protocol is a product decision: a personal agent acts for a customer, with that customer's access. Ask the owner first.

1. Settle which tasks an agent may do, and which of them need the customer to sign in.
1. Only if some tasks need sign-in: have an OAuth server that supports refresh tokens, revocation and one of the sign-in flows that the protocol allows.
1. Serve `/.well-known/poppy.json` on the main domain. It needs `protocol_version`, `organization` with your `name` and your `domain` (after a redirect, that of the last address), and one or more of `agent`, `apis` and `web`. With sign-in, also describe each scope in plain words under `auth`.
1. With sign-in, serve `/.well-known/oauth-protected-resource` on the same domain, with `resource` set to `https://<your domain>`, and list that address under `protected_resources` in the metadata of the issuer.

Do not publish a file with endpoints that do not work yet.

## Check it worked

```sh
curl -sSfL https://example.com/.well-known/poppy.json | jq '.protocol_version, .organization.name, .organization.domain'
```

It prints the protocol version, your name and your domain. Then, on a test copy of the site, never on the live site, complete one task that only reads as an agent would, with a test account if it needs sign-in.

## What we did here

Accepted. The site has no accounts, orders or bookings that a personal agent could handle. We listed it in our accept file with that reason ([#35](https://github.com/andrewconnell/agentic-rollcall/issues/35)). The steps above are not tested here.
