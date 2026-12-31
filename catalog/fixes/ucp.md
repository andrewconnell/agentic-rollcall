---
rule: ucp
description: Use when a store has no profile at /.well-known/ucp, or the profile is broken, incomplete or behind a redirect.
applies: Stores that run a Universal Commerce Protocol service. A store without one publishes nothing, and its owner can accept the warning.
needs: decision
---

# A UCP profile is published

## Fix

1. Ask the owner whether the store sells, or wants to sell, through agents by UCP, and with which payment provider. If not, publish no profile. The owner accepts or excludes the rule. If a profile is there with no service behind it, propose to remove it.
1. Find out who runs the UCP service: the store's platform, a provider or the store's own code. If a platform does, use its setting and write no second profile. If nobody does, stop here. Building one is a project for the owner to approve and to test in the provider's test mode.
1. Read the current specification. UCP still changes. This entry follows version 2026-08-25.
1. Write the profile from what works today. Inside `ucp`, these are required:
   - `version`: the UCP version that the service implements.
   - `services`: one key for each service, with a list of its transports.
   - `payment_handlers`: the handlers that the owner has configured, or `{}`.
1. Under `capabilities`, list only what an agent can use now. Leave out planned ones. The example is for a REST service of version 2026-08-25 with checkout only. Change every version, transport and capability to what runs:

```json
{
  "ucp": {
    "version": "2026-08-25",
    "services": {
      "dev.ucp.shopping": [{
        "version": "2026-08-25",
        "spec": "https://ucp.dev/2026-08-25/specification/overview/",
        "transport": "rest",
        "schema": "https://ucp.dev/2026-08-25/services/shopping/rest.openapi.json",
        "endpoint": "<address of the store's UCP API>"
      }]
    },
    "capabilities": {
      "dev.ucp.shopping.checkout": [{
        "version": "2026-08-25",
        "spec": "https://ucp.dev/2026-08-25/specification/shopping/checkout",
        "schema": "https://ucp.dev/2026-08-25/schemas/shopping/checkout.json"
      }]
    },
    "payment_handlers": {}
  }
}
```

1. If the profile has `keys`, they are public keys only. A private key, such as the `d` member of a JWK, never goes in the profile or the repository.
1. Serve it over HTTPS at exactly `/.well-known/ucp`, as `application/json`, with `Cache-Control: public, max-age=60` or longer. Set these in the route or the host's header settings. This path must answer with no redirect, not even to `www.`. Leave the redirects of other paths alone.

See https://ucp.dev/latest/specification/overview/.

## Check it worked

This reads the profile, and stops at a redirect:

```sh
curl -sSfL --max-redirs 0 https://example.com/.well-known/ucp | python3 -c '
import json,re,sys
u=json.load(sys.stdin)["ucp"]
assert re.fullmatch(r"\d{4}-\d\d-\d\d", u["version"]), "version is not a date"
assert u["services"] and "payment_handlers" in u, "a required member is missing"
for n,l in u["services"].items():
    for s in l: print(n, s["version"], s["transport"], s.get("endpoint"))
print(u["version"], list(u.get("capabilities",{})))'
```

It prints each service with its address, then the version and the capabilities, with no error. The owner confirms that each one works in test mode.

## What we did here

Not done here: the project site sells nothing, and `/.well-known/ucp` answers 404. The steps above are not tested here.
