---
rule: agent-task-access
description: Use when a site has an API or another sign that agents may act on it, but no MCP server or command-line tool.
applies: Products that people operate, such as an app or a service with an API. A site that people only read can accept or exclude the rule.
needs: decision
---

# Agents can do tasks through an interface

## Fix

Ask the owner whether agents should do tasks on this site, and which. An MCP server or a command-line tool is a product that somebody must run, secure and support. "Not now" is a good answer: then accept or exclude the rule.

1. Look for an interface that exists but is not announced. If there is one, go to the last step.
1. List the main tasks of a user, such as finding an order, reading a report or creating a booking. Mark each as one that only reads or one that changes something.
1. Choose the form with the owner. An MCP server suits a service that people reach through an assistant. A command-line tool suits a product that developers run in a terminal. One of them is enough.
1. Start with the tasks that only read. Build on the API that the site has, and give each tool one clear task, a name, and a description of when to use it.
1. Keep the rules of the site. Each call runs as the signed-in user, with that user's rights, the same validation and the same limits. Do not add an account that can do everything, open an endpoint, or skip a sign-in for agents.
1. Add tasks that change something later, one at a time, when the owner agrees. Paying, deleting and sending ask the person first.
1. The owner supplies each account, client or key that is needed. None goes in the repository.
1. Announce it when it works, and not before:
   - **MCP server:** a server card, listed in `/.well-known/ai-catalog.json`, and a link in `llms.txt`.
   - **Command-line tool:** the command that installs or runs it, such as `npx your-tool`, as text on the home page or in `llms.txt`.

## Check it worked

Run the lines for the form you chose:

```sh
curl -sSfL https://example.com/.well-known/ai-catalog.json | jq -r '.entries[] | select((.type // "") | test("mcp-server-card")) | .url // .identifier'
curl -sSfL https://example.com/llms.txt | grep -iE '(npx|bunx|uvx|pipx run|(brew|cargo|winget|pipx) install|npm (i|install) (-g|--global)) |command.line|\bCLI\b'
```

The first prints the address of the server card. The second prints the line with the command. Then, on a test copy of the site, never on the live site, the owner connects a client with a test account and asks for one task that only reads. The answer matches what the test copy shows.

## What we did here

Nothing to do for the command-line tool: the project has one, and the site shows the `npx` command that runs it. There is no MCP server.
