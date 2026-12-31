---
rule: login-wall-alternative
description: Use when pages need a login and an agent finds no public way to their content.
applies: Sites with gated pages whose content, or a part of it, may be public. Otherwise the owner can accept the failure.
needs: decision
---

# Gated content has another way in

## Fix

1. List the pages that need a login. Ask the owner what of each may be public, and in what form.
   - The full text, for documentation that is gated by habit.
   - An excerpt or an overview that says it is one, and says how to get the rest.
   - Nothing. Then stop: the owner accepts the rule. Never copy paid or private content to a public address to pass.
1. If the full text may be public, the simplest fix is to remove the login from those pages.
1. Otherwise publish the approved text as markdown. The addresses that are tried for a page `/guide/setup` are `/guide/setup.md` and `/guide/setup/index.md`. A request for the page with `Accept: text/markdown` also counts.
1. Exempt only those markdown addresses from the authentication rule, in the middleware, the CDN access policy or the server config.
1. Generate the files from the same source as the pages, and keep private parts out in that step.
1. Link them from `/llms.txt`. An `llms.txt` file alone helps, but still gives a warning.

## Check it worked

```sh
curl -sSL -o /dev/null -w '%{http_code} %{content_type}\n' https://example.com/guide/setup.md
```

It prints `200 text/markdown`, with or without a charset. Read the file: it holds only what the owner approved.

## What we did here

Nothing to do: the site has no page behind a login.
