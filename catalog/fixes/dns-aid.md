---
rule: dns-aid
description: Use when a domain has no DNS records under _agents that lead to its agent services.
applies: Domains that run an agent service, such as an MCP server or an A2A agent. A domain without one should accept or exclude the rule.
needs: decision
---

# DNS records announce agent endpoints

## Fix

Ask the owner whether to follow a draft here. DNS-AID is an individual Internet-Draft without any standing at the IETF yet, and its names can still change. To wait is a sound choice: then accept the rule.

1. List the agent services that answer today, with host, path and protocol. If there are none, stop. A record must never lead to a service that does not exist.
1. Read the current draft at https://datatracker.ietf.org/doc/draft-mozleywilliams-dawn-dnsaid/. This entry follows version 00 of November 2026.
1. If the domain has a catalog of its services, such as `/.well-known/ai-catalog.json`, write an index record that leads to the host of the catalog:

   ```text
   _index._agents.example.com. 3600 IN SVCB 1 www.example.com. alpn="h2" port=443
   _index._agents.example.com. 3600 IN TXT  "well-known=ai-catalog.json"
   ```

   The target is a real host name with a valid certificate, and no part of it starts with `_`. In `alpn`, name only what that host speaks.
1. Without a catalog, describe one server at its own host name. Then add an alias, which is an SVCB record with priority 0, at a name such as `_mcp._agents.example.com`. The draft does not fix the label before `_agents`:

   ```text
   mcp.example.com.          3600 IN SVCB 1 . alpn="h2" port=443
   mcp.example.com.          3600 IN TXT  "proto=mcp" "path=/mcp"
   _mcp._agents.example.com. 3600 IN SVCB 0 mcp.example.com.
   ```

   If that name is a CNAME, it can hold no other record. Do not replace the CNAME. Ask the owner whether to wait or to use another name.
1. `proto`, `path` and `well-known` have no registered number for SVCB yet, so a DNS host can refuse them there. The draft puts them in a TXT record at the same name, as above. A host that has no SVCB at all can use the TXT record alone, for a service on that same name. The scan does not see such a record, because it looks only under `_agents`. Then accept the rule.
1. Give the records to the owner as text. The owner adds them at the DNS host. Do not change or remove another record, and do not turn on DNSSEC for this: a mistake there can take the whole domain offline. The draft recommends DNSSEC, and the owner decides.
1. Remove the records when the service goes away.

## Check it worked

```sh
for n in _index._agents _agents _mcp._agents _a2a._agents; do
  for t in SVCB TXT; do dig +noall +answer "$n.example.com" "$t"; done
done
```

It prints at least one record, and the target in it is the host you meant. An old `dig` that does not know `SVCB` takes `TYPE64`. A wildcard record that answers for every name does not count. A new record appears only when the cached old answer expires.

## What we did here

Not done here: the project runs no agent service, so a record would lead nowhere. The steps above are not tested here.
