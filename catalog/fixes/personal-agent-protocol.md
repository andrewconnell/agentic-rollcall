---
rule: personal-agent-protocol
description: Use when a scan finds no discovery file for personal agents on a site.
applies: Companies whose customers have accounts, orders or bookings that a personal agent could handle. Other sites can accept the rule.
needs: decision
---

# Personal agents get a discovery file

## Fix

Support for this protocol is a product decision: a personal agent acts for a customer, with that customer's access. Ask the owner first.

1. Settle which tasks an agent may do and which scopes they need.
1. Have an OAuth server that supports refresh tokens, revocation and one of the sign-in flows that the protocol allows. The file is of no use without it.
1. Serve `/.well-known/poppy.json` on the main domain. It needs the protocol version, the organization, the scopes with a plain description of each, and the endpoints or APIs that an agent may use.
1. Serve the OAuth documents that the specification asks for on the same domain, and make the issuer in them the same everywhere.

Do not publish a file with endpoints that do not work yet.

## Check it worked

```sh
curl -s https://example.com/.well-known/poppy.json | jq '.protocol_version, .organization.domain'
```

It prints the protocol version and your domain. Then complete one sign-in and one task with a test account.

## What we did here

Waiting for a decision ([#35](https://github.com/andrewconnell/agentic-rollcall/issues/35)). The site has no accounts and nothing to order. The steps above are not tested here.
