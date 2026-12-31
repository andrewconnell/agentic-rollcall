---
rule: mcp-apps
description: Use when an MCP tool has an interactive view that clients cannot find or load.
applies: MCP servers with a tool that shows an interactive view. A server whose tools return only text or data can accept or exclude the rule.
needs: server
---

# MCP tools link their app views

## Fix

1. Ask the owner whether a tool of the server has a view, or whether one is wanted. If not, publish nothing and accept or exclude the rule. A tool that answers in text is complete without a view.
1. Read the current text of MCP Apps at https://github.com/modelcontextprotocol/ext-apps. This entry follows its stable version of 2026-01-26.
1. In the tool's definition, put the view's address in `_meta.ui.resourceUri`:

   ```json
   {
     "name": "show_forecast",
     "description": "Shows the forecast for a place.",
     "inputSchema": { "type": "object", "properties": { "place": { "type": "string" } } },
     "_meta": { "ui": { "resourceUri": "ui://weather/forecast" } }
   }
   ```

   Replace the older flat key `ui/resourceUri`, which is deprecated.
1. Serve that exact address from `resources/read`. The answer is one full HTML document with the MIME type `text/html;profile=mcp-app`.
1. List the other origins that the view needs in `_meta.ui.csp` of the resource: `connectDomains` for requests, and `resourceDomains` for scripts, styles, images and fonts. A client blocks every origin that is not listed. Name only those that the view uses.
1. Ask in `permissions` only for what the view uses, such as the camera.
1. Return a useful text result from the tool as well. A client without support for views shows only that.
1. Put no key, token or data of a user in the HTML. The view gets its data from the tool's result. A button in the view that changes something follows the same rights and checks as the tool.

## Check it worked

Set `v` to the address of the view. This lists the tools and reads the view. It calls no tool and sends no credential:

```sh
u=https://example.com/mcp v=ui://weather/forecast p=io.modelcontextprotocol
c='{"extensions":{"'$p'/ui":{"mimeTypes":["text/html;profile=mcp-app"]}}}' i='{"name":"check","version":"1"}'
ask() { curl -sS -m 20 -D "${4:-/dev/null}" -w '%{stderr}%{http_code} %{content_type}\n' "$u" -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' -H "MCP-Protocol-Version: $r" -H "Mcp-Session-Id: $s" -H "Mcp-Method: $1" -H "Mcp-Name: $v" -d '{"jsonrpc":"2.0",'"$2"'"method":"'$1'","params":{'"$3"'"_meta":{"'$p'/protocolVersion":"'$r'","'$p'/clientInfo":'"$i"',"'$p'/clientCapabilities":'"$c"'}}}' | sed -E '/^(event|id|retry)?:/d; s/^data: *//'; }
r=2025-11-25
a=$(ask initialize '"id":1,' '"protocolVersion":"'$r'","capabilities":'"$c"',"clientInfo":'"$i," -)
s=$(echo "$a" | tr -d '\r' | awk 'tolower($1)=="mcp-session-id:"{print $2}')
case $a in *'"serverInfo"'*) ask notifications/initialized;; *) r=2026-07-28;; esac
ask tools/list '"id":2,' | jq -c '.error // (.result.tools[] | {name, view: ._meta.ui.resourceUri})'
ask resources/read '"id":3,' '"uri":"'$v'",' | jq -c '.error // (.result.contents[] | {uri, mimeType})'
```

Each tool is listed with its view or `null`, then the view with `text/html;profile=mcp-app`. On 401, the owner looks in a client of their own.

## What we did here

Not done here: the project has no MCP server, so no tool has a view. The steps above are not tested here.
