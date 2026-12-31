---
rule: acp
description: Use when a store has no /.well-known/acp.json, or the file is broken or lacks a required field.
applies: Stores that run an Agentic Commerce Protocol checkout. A store without one publishes nothing, and its owner can accept the warning.
needs: decision
---

# ACP support is announced

## Fix

1. Ask the owner whether the store sells, or wants to sell, through agents by ACP, and with which payment provider. If not, publish no file. The owner accepts or excludes the rule. If a file is there with no checkout behind it, propose to remove it.
1. Look for a working ACP checkout: in the store's platform, at the payment provider, or in the code. The file only announces it. If a platform or provider runs it and can publish the file, use that and write no second one. Without a checkout, stop here. Building it is a project of its own, for the owner to approve and to test in the provider's test mode.
1. Read the current specification. ACP still changes. This entry follows version 2026-04-17, the first release with this file in its schema. The RFC for the file is still a proposal, and the ACP site says that discovery is still being worked on. Tell the owner that few agents may read it yet.
1. Write the file from what the checkout really does. All these members are required:
   - `protocol`: `name` is `acp`, `version` is the newest version that the checkout supports, and `supported_versions` lists all of them, oldest first.
   - `api_base_url`: the address before `/checkout_sessions`.
   - `transports`: `rest`, and `mcp` only if an MCP server runs.
   - `capabilities.services`: only those that work, out of `checkout`, `orders`, `delegate_payment` and `carts`.

```json
{
  "protocol": {
    "name": "acp",
    "version": "<YYYY-MM-DD>",
    "supported_versions": ["<YYYY-MM-DD>"]
  },
  "api_base_url": "<address of the store's ACP API>",
  "transports": ["rest"],
  "capabilities": { "services": ["checkout"] }
}
```

1. Leave out merchant ids, keys, tokens and the settings of the payment provider. The file is public.
1. Serve it at `/.well-known/acp.json` on the store's domain as `application/json`, without a login, with `Cache-Control: public, max-age=3600` or longer. Check that the build copies folders that start with a dot.
1. Tell the owner that the file lists no product with an assistant. Each AI platform has its own process to join.

See https://github.com/agentic-commerce-protocol/agentic-commerce-protocol, `rfcs/rfc.discovery.md` and the newest folder in `spec/`.

## Check it worked

This reads the file and creates no checkout:

```sh
curl -sSfL https://example.com/.well-known/acp.json | python3 -c '
import json,re,sys
d=json.load(sys.stdin); p=d["protocol"]
assert p["name"]=="acp" and p["version"]==p["supported_versions"][-1], "check protocol"
assert re.fullmatch(r"\d{4}-\d\d-\d\d", p["version"]), "version is not a date"
assert d["api_base_url"].startswith("https://"), "api_base_url is not an https address"
assert "rest" in d["transports"] and d["capabilities"]["services"], "check transports and services"
print(p["version"], d["api_base_url"], d["capabilities"]["services"])'
```

It prints the version as a date, the API address and the services, with no error. The owner confirms that each service listed works in test mode.

## What we did here

Not done here: the project site sells nothing, and `/.well-known/acp.json` answers 404. The steps above are not tested here.
