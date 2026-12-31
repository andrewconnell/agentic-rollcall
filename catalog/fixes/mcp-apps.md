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
1. In the definition of the tool, put the address of the view in `_meta.ui.resourceUri`:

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
1. List the other origins that the view needs in `_meta.ui.csp` of the resource: `connectDomains` for requests, and `resourceDomains` for scripts, styles, images and fonts. A client blocks every origin that is not listed. Name only those that the view uses, and prefer to put everything in the document.
1. Ask in `permissions` only for what the view uses, such as the camera. Most views need none.
1. Return a useful text result from the tool as well. A client without support for views shows only that.
1. Put no key, token or data of a user in the HTML. The view gets its data from the tool's result. A button in the view that changes something follows the same rights and checks as the tool.

## Check it worked

The MCP Inspector lists the tools and reads the views. It calls no tool, and `--stored-auth-only` keeps it from starting a sign-in:

```sh
npx -y @modelcontextprotocol/inspector --cli https://example.com/mcp --transport http --stored-auth-only --advertise-apps --method tools/list --app-info
```

It prints one line for each tool. A tool with a view has `"hasApp":true`, its `ui://` address and no `resourceError`. Then the owner opens the server in a client that supports MCP Apps, uses the tool once, and sees the view without an error in the console.

## What we did here

Not done here: the project has no MCP server, so no tool has a view. The steps above are not tested here.
