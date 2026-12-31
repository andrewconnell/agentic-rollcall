---
rule: mpp
description: Use when a site asks for payment by MPP but its /openapi.json states no terms, or incomplete ones.
applies: Sites that charge for API calls by the Machine Payments Protocol. A site that does not charge that way needs nothing.
needs: decision
---

# MPP payment terms are published

## Fix

1. Ask the owner whether the site charges for API calls by MPP. If not, add no terms, and propose to remove any that are there. The owner accepts or excludes the rule.
1. Look for an OpenAPI document at `/openapi.json`. The terms stand in it, so it comes first. If there is none, describe the operations that are meant for the public, and no internal ones, in one, with `openapi`, `info.title`, `info.version` and `paths`.
1. Read the current specification. MPP still changes. This entry follows `draft-payment-discovery-01` of 29 December 2026, which expires on 2 July 2027.
1. Take the terms from the running payment configuration, or ask the owner. Never set a price, a currency or a payment method yourself.
1. On each operation that costs money, and on no other, write `x-payment-info` with a list of `offers`, and a `402` under `responses`. An offer needs:
   - `intent`: `charge` for a price per request, or `session` for metered use.
   - `method`: the payment method, such as `stripe` or `tempo`.
   - `amount`: a string of digits in the smallest unit of the currency, such as cents. Use `null` when the price depends on the request.
   - `currency` is optional, but a price is unclear without it.

```json
"x-payment-info": {
  "offers": [{
    "intent": "charge",
    "method": "<the owner's payment method>",
    "amount": "<price in the smallest unit>",
    "currency": "<currency>"
  }]
},
"responses": {
  "200": { "description": "The report" },
  "402": { "description": "Payment Required" }
}
```

1. If the server uses an MPP library that writes this document from the routes, use it. The terms then change together with the prices. Clients follow the 402 answer when the two differ. Compare the two in the provider's test mode first.
1. Serve the document over HTTPS as `application/json`, free and without a login. It holds no key and no secret.

See https://mpp.dev/extensions/discovery and https://paymentauth.org/draft-payment-discovery-01.

## Check it worked

This reads the document and calls no paid operation:

```sh
curl -sSfL https://example.com/openapi.json | python3 -c '
import json,re,sys
n=0
for path,item in json.load(sys.stdin)["paths"].items():
    for verb,op in item.items():
        if not isinstance(op,dict) or "x-payment-info" not in op: continue
        i=op["x-payment-info"]
        for o in i.get("offers",[i]):
            a=o["amount"]; n+=1
            ok=(a is None or re.fullmatch("0|[1-9][0-9]*",str(a)) and isinstance(a,str)) and "402" in op.get("responses",{})
            print(verb,path,o["intent"],o["method"],a,o.get("currency"),bool(ok))
if not n: sys.exit("no offer")'
```

It prints one line for each offer, and each ends in `True`. The owner compares the prices with those in the running configuration. Do not send a payment to check this.

## What we did here

Not done here: the project site has no API and charges for nothing, and `/openapi.json` answers 404. The steps above are not tested here.
