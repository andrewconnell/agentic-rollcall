---
rule: mcp-server-responds
description: Use when a site announces an MCP server and its address gives a web page, an error or no list of tools.
applies: Sites that announce a remote MCP server. A site that announces none has nothing to fix.
needs: server
---

# The MCP server answers

## Fix

1. Ask the owner whether the server is still meant to run. If it is gone, or never existed, remove every mention: its card, its entry in `/.well-known/ai-catalog.json` and in `poppy.json`, and the links on the home page and in `llms.txt`. Then you are done.
1. Compare the announced address with the one in the server's code or hosting settings. Correct the one that is wrong. The address is the MCP endpoint itself, such as `https://example.com/mcp`, and not a page about it.
1. Find out what answers there now:
   - **A web page:** the site catches the path before the server sees it. Send that path to the server, ahead of the rule for the single-page app.
   - **404 or 405 for POST:** the proxy or host does not pass POST on, or the path is different. A static host cannot run a server.
   - **A redirect:** announce the final address. A 301 or 302 can turn a POST into a GET.
   - **403 or a challenge:** see which rule of the firewall refuses the client. Ask the owner before you change one, and change it for this path only.
1. If the server still uses the separate HTTP+SSE transport, move it to Streamable HTTP. The older one is deprecated.
1. Use a current official SDK of MCP, and let it handle the versions. In revision `2026-07-28` a client can call `server/discover`, and in older ones it starts with `initialize`. A server for the public should answer both kinds of client for now.
1. Return at least one tool from `tools/list`.
1. If the server asks for sign-in, leave that on. Answer a caller without a token with 401 and a header `WWW-Authenticate: Bearer resource_metadata="…"`, which holds the address of its protected resource metadata. Keep the check of the `Origin` header: the transport requires it.

## Check it worked

The MCP Inspector is the public test client of the project. This makes it open a connection and ask for the list of tools. It calls no tool and changes nothing. Keep `--stored-auth-only`: without it, the client can register itself at the site's authorization server.

```sh
npx -y @modelcontextprotocol/inspector --cli https://example.com/mcp --transport http --stored-auth-only --method tools/list
```

It prints the tools. An `error` that mentions `text/html` means that a web page answered. For a server with sign-in, look at the refusal instead of signing in:

```sh
curl -sS -o /dev/null -D - https://example.com/mcp | grep -iE '^(HTTP/|www-authenticate:|content-type:)'
```

It shows 401 and the header with `resource_metadata`. A server that answers 405 here takes POST only: then look for the header in its code. If you removed the server, search the site for the old address: nothing names it.

## What we did here

Not done here: the project has no MCP server, and the site announces none. The steps above are not tested here.
