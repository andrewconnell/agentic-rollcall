---
rule: ai-catalog
description: Use when a scan finds no AI catalog, or one that is not valid or not linked.
applies: Sites that offer at least one resource to agents, such as a skill, an MCP server, an agent or an API. A site with none should accept the rule.
needs: files
---

# An AI catalog is published

## Fix

1. List what the site really offers to agents. Each resource must have an address that answers.
1. Write `/.well-known/ai-catalog.json` with `specVersion`, a `host` object with the `displayName` of the site, and one object in `entries` per resource:
   - `identifier`: `urn:air:<your domain>:<name>:<kind>`. Keep it the same for as long as the resource exists.
   - `type`: the media type of the resource, such as `application/mcp-server-card+json` or `application/agent-skills+md`.
   - `url`: the absolute address of the resource.
   - `displayName`, `description`, and in `representativeQueries` two to five requests that a person could make and this resource answers.
1. Serve the file as `application/ai-catalog+json` where you control the headers.
1. Generate the file in the build, from the same source as the resources, so that it cannot name one that is gone.
1. Add `<link rel="ai-catalog" href="/.well-known/ai-catalog.json">` to the `<head>` of the home page. Where you control the headers, send the same link in a `Link` header.
1. Check that the host publishes folders that start with a dot. Some leave them out and say nothing:
   - **GitHub Pages from a workflow:** set `include-hidden-files: true` on `actions/upload-pages-artifact`.
   - **GitHub Pages from a branch:** if Jekyll builds the site, add `include: [".well-known"]` to `_config.yml`. If it does not, add an empty `.nojekyll` file. Do not add that file to a Jekyll site: it turns Jekyll off.

```json
{
  "specVersion": "0.9",
  "host": { "displayName": "Example", "identifier": "example.com" },
  "entries": [
    {
      "identifier": "urn:air:example.com:order-status:skill",
      "displayName": "order-status",
      "type": "application/agent-skills+md",
      "url": "https://example.com/.well-known/agent-skills/order-status/SKILL.md",
      "description": "Look up where an order is.",
      "representativeQueries": ["where is my order", "has order 1234 shipped"]
    }
  ]
}
```

## Check it worked

```sh
curl -sSfL https://example.com/.well-known/ai-catalog.json | jq -r '.entries[].url // empty' | xargs -n 1 curl -sSL -o /dev/null -w '%{http_code} %{url}\n'
curl -sSfL https://example.com/ | tr '\r\n' '  ' | grep -oiE '<link[^>]*ai-catalog[^>]*>'
```

The first command prints 200 for every resource. The second prints the link.

## What we did here

The build writes the catalog with one entry, for the skill `add-agentic-rollcall`, and the head of the home page links to it. A test compares the whole file. GitHub Pages cannot send the `Link` header, so a Cloudflare Worker in front of it does ([#68](https://github.com/andrewconnell/agentic-rollcall/issues/68)). Work: [#32](https://github.com/andrewconnell/agentic-rollcall/issues/32).
