---
rule: agent-checkout
description: Use when a store shows no public way for an agent to pay, by UCP, ACP, AP2, x402 or MPP.
applies: Stores whose owner wants to sell through agents. Supporting none of the protocols is normal, and the owner can accept the warning.
needs: decision
---

# Checkout accepts agent payments

## Fix

1. Ask the owner whether agents may buy here at all, from which assistants, and who carries refunds, fraud and disputes. If the answer is no or not yet, change nothing. The owner accepts or excludes the rule.
1. Find what the store runs on: its platform, its payment provider, and the contract with each. Read their current documentation on agent sales. A feature that they already offer comes before code of your own.
1. If an agreement with an assistant's platform already takes the orders, the work is done. It can leave no public trace, so the warning stays. The owner can accept it.
1. Otherwise, give the owner the options and let them choose one:
   - **UCP or ACP:** a checkout API for a store that sells products.
   - **AP2:** proof that the buyer authorized the purchase. It works with a UCP checkout or an A2A agent.
   - **x402 or MPP:** a price for each request to an API, rather than for a cart.
1. Read the current specification of the chosen one before you build. These protocols are young, and names change between versions.
1. If the owner chose one, build against the test mode of the payment provider. The owner opens accounts, creates keys and webhooks, enables payment methods and sets prices. Secrets belong in the host's secret store, never in the repository or a public file.
1. Keep a step where the buyer sees the final total and confirms it. Calculate prices, tax and stock on the server.
1. Publish the protocol's file only when its checkout works from start to end in test mode and the owner approves the launch.

## Check it worked

For UCP or ACP, this lists the checkout that each file announces. It only reads:

```sh
for f in ucp acp.json; do echo "$f:"; curl -sSfL "https://example.com/.well-known/$f" | python3 -c '
import json,sys
d=json.loads(sys.stdin.read() or "{}")
n=d.get("ucp",{}).get("capabilities") or d.get("capabilities",{}).get("services",[])
n=[x["name"] if isinstance(x,dict) else x for x in n]
print([x for x in n if x.split(".")[-1]=="checkout"])'; done
```

The file of the chosen protocol prints a name that ends in `checkout`. A 404, `[]` or a JSON error for the other one is fine: the store does not have it. For AP2, x402 or MPP, look at the agent card, the 402 answer or `/openapi.json` instead.

Test a purchase only in the provider's test mode, never with real money.

## What we did here

Not done here: the project site sells nothing. The steps above are not tested here.
