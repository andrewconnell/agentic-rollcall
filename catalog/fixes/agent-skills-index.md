---
rule: agent-skills-index
description: Use when a scan finds no index of Agent Skills on a site.
applies: Sites with a task that an agent can do for a visitor by following written steps. A site with no such task should accept the rule.
needs: files
---

# Agent Skills are listed in an index

## Fix

1. Find a task that people come to the site to do and that an agent can finish with instructions alone, such as installing the product. If the site has a runbook for agents already, use it. If there is no such task, stop and accept the rule.
1. Write the skill as `/.well-known/agent-skills/<name>/SKILL.md`: front matter with `name` and `description`, then the steps. The name has lowercase words joined by hyphens and equals the folder. The description says what the skill does and in which situations to pick it.
1. Tell the agent in the steps when to ask the person first, and what it must not do without approval.
1. Write `/.well-known/agent-skills/index.json` with one object per skill. `digest` is the SHA-256 of the skill file, byte for byte, so compute it in the build after the file is written.
1. Check that the host publishes folders that start with a dot. Some leave them out and say nothing:
   - **GitHub Pages from a workflow:** set `include-hidden-files: true` on `actions/upload-pages-artifact`.
   - **GitHub Pages from a branch:** if Jekyll builds the site, add `include: [".well-known"]` to `_config.yml`. If it does not, add an empty `.nojekyll` file. Do not add that file to a Jekyll site: it turns Jekyll off.
1. Serve the index as `application/json` and the skill as `text/markdown` or `text/plain`. Most hosts do this from the file name.

```json
{
  "$schema": "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
  "skills": [
    {
      "name": "order-status",
      "type": "skill-md",
      "description": "Look up where an order is. Use when someone asks about a delivery.",
      "url": "/.well-known/agent-skills/order-status/SKILL.md",
      "digest": "sha256:<64 hex digits>"
    }
  ]
}
```

## Check it worked

```sh
name=order-status
curl -sSfL https://example.com/.well-known/agent-skills/index.json | jq -r '.skills[] | .url, .digest'
curl -sSfL "https://example.com/.well-known/agent-skills/$name/SKILL.md" | shasum -a 256
curl -sSfIL "https://example.com/.well-known/agent-skills/$name/SKILL.md" | grep -i '^content-type'
```

Set `name` to the name of your skill. The two digests are equal, `curl` prints no error, and the skill is served as text. Then, on a test copy of the site, never on the live site, give the address of the skill to an agent and ask for a task that only reads: it must finish it.

## What we did here

The build turns the runbook in `llms.txt` into the skill `add-agentic-rollcall`, so the two cannot differ, and computes the digest from the file on disk. The index follows version 0.2.0 of the discovery draft. The upload to GitHub Pages now includes dot folders, and the build fails if any dot path other than `/.well-known/` is in the site. Work: [#32](https://github.com/andrewconnell/agentic-rollcall/issues/32).
