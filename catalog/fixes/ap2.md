---
rule: ap2
description: Use when a store's A2A agent card declares no AP2 support, or declares it with an empty or broken list of roles.
applies: Stores whose agent takes purchases by the Agent Payments Protocol. A store without such an agent declares nothing, and its owner can accept the warning.
needs: decision
---

# AP2 support is announced

## Fix

1. Ask the owner whether the store's agent takes purchases by AP2, or should, and with which payment provider. If not, declare nothing. An agent that only answers questions needs no AP2. The owner accepts or excludes the rule.
1. Find the A2A agent card at `/.well-known/agent-card.json` and the agent behind it. The card comes first, and only for an agent that works. If there is none, stop here.
1. Read the current specification. AP2 still changes. This entry follows version 0.2 of April 2026.
1. Confirm that the store does the merchant's part, itself or through its provider. It signs the checkout, verifies the buyer's Checkout Mandate before it completes the order, and returns a signed receipt. Plain code must do the verification, not a language model. If a part is missing, declare nothing yet.
1. Test with mock payment methods or the provider's test mode. The owner creates the signing keys and accounts. Private keys belong in the host's secret store, never in the card or the repository.
1. When it works and the owner approves, declare it in one of these places:
   - **Agent card:** an entry in `capabilities.extensions` whose `uri` is the AP2 address that the agent's own library uses. Version 0.2 does not define this entry in its text, and the address differs between versions, so do not guess it. Version 0.1 also required `params.roles`. If the entry has roles, list the ones that the agent plays, such as `merchant`, and never leave the list empty.
   - **UCP profile:** if the store has a working UCP checkout, the capability `dev.ucp.common.payment.ap2_mandate` in `/.well-known/ucp`. That is its name in UCP version 2026-08-25. Take its members from the UCP page below.
1. If the declaration is there but the agent has no AP2 support, propose to remove it.

See https://ap2-protocol.org/ap2/specification/ and https://ucp.dev/latest/specification/payment/extensions/ap2-mandates/.

## Check it worked

For the agent card, this prints its AP2 entries and starts no purchase:

```sh
curl -sSfL https://example.com/.well-known/agent-card.json | python3 -c '
import json,re,sys
e=json.load(sys.stdin).get("capabilities",{}).get("extensions",[])
e=[x for x in e if re.match(r"https?://(www\.)?(ap2-protocol\.org|github\.com/google-agentic-commerce/ap2)(/|$)",x["uri"],re.I)]
if not e: sys.exit("no AP2 entry")
for x in e:
    r=(x.get("params") or {}).get("roles","no roles given")
    print(x["uri"], r)
    if r!="no roles given" and not (isinstance(r,list) and r): sys.exit("roles is not a list with a role")'
```

It prints the address, and the roles or `no roles given`, with no error. For the UCP profile:

```sh
curl -sSfL --max-redirs 0 https://example.com/.well-known/ucp | python3 -c '
import json,sys
c=json.load(sys.stdin)["ucp"].get("capabilities",{})
print([n for n in c if n.endswith(".ap2_mandate")] or sys.exit("no AP2 capability"))'
```

It prints the name of the capability. The owner confirms that a purchase with a mandate works in test mode. Never test with a real payment.

## What we did here

Not done here: the project site sells nothing and runs no agent, and `/.well-known/agent-card.json` answers 404. The steps above are not tested here.
