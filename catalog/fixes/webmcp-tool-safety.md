---
rule: webmcp-tool-safety
description: Use when a WebMCP tool definition holds a key or another secret, or lacks the annotations that state its effect.
applies: Pages that register WebMCP tools.
needs: content
---

# WebMCP tool definitions are safe to expose

## Fix

1. List the page's tools: calls of `registerTool`, and forms with `toolname`. Look at the definitions, their default values and examples, and the code that runs on a call.
1. Look for keys, tokens, passwords, internal host names and data of real users. Everything that the browser receives is public, also in minified code and source maps.
1. If you find a secret, tell the owner at once where it is, and do not repeat its value. It counts as stolen: the owner revokes it at the provider and gets another. Removing it from the code is not enough, because old copies and the history of the repository still have it.
1. Move the call that needs the secret to your server. The server keeps the new secret in the host's secret store, checks who asks, and limits how often. An open relay is no better than the open key.
1. State the effect of each tool in its annotations, and make it true. Read the names in the current draft, https://webmachinelearning.github.io/webmcp/. At the end of 2026 it has:
   - `effectHint`: `none` for a tool that only reads, `modifies` for a small change that is easy to undo, `consequential` for one that buys, sends, deletes or cannot be undone
   - `outputTrustHint`: `untrusted` when the result can hold text from other people, such as reviews
   - `audienceHint`: `user`, or `developer` for a debugging tool

   Chromium 159 has `readOnlyHint`, `consequentialHint`, `untrustedContentHint` and `debugging` instead.
1. Never mark a tool that changes something as one that only reads. When you are not sure, choose the more careful value.
1. An annotation is a hint and protects nothing. Keep the checks on the server, and ask the person before a tool does something that cannot be undone.
1. Say in the description everything that the tool does. Ask for no personal data that it does not need.

## Check it worked

Run this in the console of the page. Of a match, it shows the first characters only:

```js
const secret = /\b(sk|rk)_live_\w{8,}|\bsk-(?=[\w-]*\d)[\w-]{20,}|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_\w{20,}|\bxox[abprs]-[\w-]{10,}|PRIVATE KEY-----|\beyJ[\w-]{10,}\.[\w-]{10,}/;
for (const s of document.scripts) {
  const code = s.src ? await fetch(s.src).then(r => r.text(), () => null) : s.text;
  const hit = code?.replace(/\\+[nrt]/g, ' ').match(secret);
  if (code === null || hit) console.warn(s.src || 'inline script', hit ? hit[0].slice(0, 8) + '…' : 'could not be read');
}
if (document.modelContext) for (const t of await document.modelContext.getTools())
  console.log(t.name, secret.test(JSON.stringify([t.description, t.inputSchema]).replace(/\\+[nrt]/g, ' ')) ? 'HOLDS A SECRET' : '', t.annotations);
else console.log('no WebMCP in this browser: the tools were not read');
```

No line shows a part of a secret or `HOLDS A SECRET`. A script that could not be read is on another origin: open it yourself. The pattern knows only some forms, so also search the code for `key`, `token` and `secret`. With WebMCP on, each tool's annotations are true.

## What we did here

Not done here: the site offers no WebMCP tools. Whether it should is an open decision ([#34](https://github.com/andrewconnell/agentic-rollcall/issues/34)). The steps above are not tested here.
