---
rule: mcp-server-responds
description: Use when a site announces an MCP server and its address gives a web page, an error or no list of tools.
applies: Sites that announce a remote MCP server. A site that announces none has nothing to fix.
needs: server
---

# The MCP server answers

## Fix

1. Ask the owner whether the server should still run. If it is gone or never existed, remove every mention: its card, its entry in `/.well-known/ai-catalog.json` and in `poppy.json`, and the links on the home page and in `llms.txt`. Then stop.
1. Compare the announced address with the one in the server's code or hosting settings. Correct the wrong one. It is the MCP endpoint itself, such as `https://example.com/mcp`, not a page about it.
1. Find out what answers there now:
   - **A web page:** a rewrite of the site catches the path. Send it to the server ahead of that rule.
   - **404 or 405 for POST:** the proxy does not pass POST on, or the path is wrong. A static host cannot run a server.
   - **A redirect:** announce the final address. A 301 or 302 can turn a POST into a GET.
   - **403 or a challenge:** find the firewall rule that refuses the client. Ask the owner before you change one, and change it for this path only.
1. If the server still uses the deprecated HTTP+SSE transport, move it to Streamable HTTP.
1. Use a current official SDK of MCP, and let it handle the versions. A public server should answer clients of revision `2026-07-28` and of older ones, which start with `initialize`.
1. `tools/list` returns the tools that the server really has. If it has none, tell the owner. Do not add a tool to pass.
1. If the server asks for sign-in, leave that on. Answer a caller without a token with 401 and a header `WWW-Authenticate: Bearer resource_metadata="…"`, which holds the address of its protected resource metadata. Keep the check of the `Origin` header: the transport requires it.

## Check it worked

These fixed messages open a connection and list the tools. They call no tool and send no credential:

```sh
u=https://example.com/mcp p=io.modelcontextprotocol
post() { curl -sS -m 20 -D - "$u" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' "$@" | head -c 3000; echo; }
post -H 'MCP-Protocol-Version: 2026-07-28' -H 'Mcp-Method: tools/list' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{"_meta":{"'$p'/protocolVersion":"2026-07-28","'$p'/clientInfo":{"name":"check","version":"1"},"'$p'/clientCapabilities":{}}}}'
a=$(post -d '{"jsonrpc":"2.0","id":2,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"check","version":"1"}}}'); echo "$a"
s=$(echo "$a" | tr -d '\r' | awk 'tolower($1)=="mcp-session-id:"{print $2}')
for d in '"method":"notifications/initialized"' '"id":3,"method":"tools/list"'; do
  post -H 'MCP-Protocol-Version: 2025-11-25' -H "Mcp-Session-Id: $s" -d '{"jsonrpc":"2.0",'"$d}"
done
```

The first answer is for clients of revision `2026-07-28`, the last for older ones. One of them, or both, lists the tools. `text/html` is a web page, and 301 or 302 a redirect. With sign-in, 401 and `www-authenticate` with `resource_metadata` is right. If you removed the server, search the site: nothing names the old address.

## What we did here

Not done here: the project has no MCP server, and the site announces none. The steps above are not tested here.
