---
rule: a2a-agent-card
description: Use when a scan finds no A2A agent card on a site.
applies: Sites that run an agent which speaks the A2A protocol. A site without one should accept the rule.
needs: server
---

# A2A clients can find the agent card

## Fix

1. Confirm that the site runs an agent that answers A2A calls. A chat widget is not one.
1. Write the card in JSON: the name, description and version of the agent, each address under `supportedInterfaces` with its protocol and protocol version, its capabilities, the types it reads and writes by default, and one entry under `skills` for each task it can do, with an `id`, a `name`, a description and tags. State how a caller signs in, if it must.
1. Serve it at `/.well-known/agent-card.json` on the domain of the agent, as `application/json`.
1. Generate the card with the agent's own library where it offers that, so that it changes together with the agent.

## Check it worked

```sh
curl -sSfL https://example.com/.well-known/agent-card.json | jq '.name, .skills[].id'
```

It prints the name and the skills. Then point an A2A client at a test copy of the agent, never on the live site, and send one task that only reads: the agent must answer it.

## What we did here

Accepted. The site runs no agent. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.
