---
rule: webmcp-tools
description: Use when a scan finds no WebMCP tools on a page where people do things, such as search, book or buy.
applies: Pages with a form or an action. A page that is only read can accept the rule.
needs: decision
---

# The page offers WebMCP tools

## Fix

WebMCP is a draft, and browsers support it only in part. Ask the owner whether to follow a draft before you add it.

1. List what a visitor does on the page. Each such action is a candidate; reading text is not.
1. Register one tool per action from the script of the page. Give it a name, a description of the situations it is for, a JSON Schema for its input, and a function that calls the same code as the button. Take the current name of the browser's registration method from the specification, because it has changed between drafts.
1. For an action that is a plain form, look at the declarative side of WebMCP, which describes a form with attributes instead of a script. Check first that the browsers you care about support it.
1. Test for the browser feature first, so that the page works as before without it.
1. Ask the person to confirm inside the page before a tool buys, sends or deletes anything.

## Check it worked

Do this on a test copy of the site, never on the live site. With WebMCP turned on in the browser, open the page and list its tools. Call only those that read, such as a search, with valid and with wrong input. The first does what the button does. The second gives an error that says what to correct. Do not call a tool that buys, sends, deletes or changes something: read in its code that it asks the person first, and leave the rest of its test to the owner. Then repeat the visit with WebMCP turned off: the console must show no error.

## What we did here

Accepted. The site is for reading: it has no form, and its buttons only copy text, switch the theme or a tab, and play a video. We listed it in our accept file with that reason ([#34](https://github.com/andrewconnell/agentic-rollcall/issues/34)). The steps above are not tested here.
