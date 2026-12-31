---
rule: auth-md
description: Use when a scan finds no auth.md file, or when agents cannot tell how to get access to a product.
applies: Products with accounts or API keys that an agent could sign up for. A site with nothing to register for should accept the rule.
needs: server
---

# auth.md explains agent registration

## Fix

1. Decide with the owner whether an agent may register for a person, and what it may do before the person confirms. This is a product decision. If the answer is no, go to the last step.
1. Build or turn on the registration endpoints first. The file only describes them.
1. Write `/auth.md` with `auth.md` in its first heading, as a set of steps for an agent: how to discover the endpoints, how to register, how the person claims the account, how to get and refresh a token, and what to do when access is revoked.
1. Add the `agent_auth` block to the OAuth server metadata, with its `skill` field set to the address of `auth.md`.
1. If only people can get keys, a short `auth.md` that says so and links to the page for keys is still useful, but do not describe a flow that does not exist.

## Check it worked

```sh
curl -sSL -o /dev/null -w '%{http_code} %{content_type}\n' https://example.com/auth.md
```

It prints 200 and a type other than `text/html`, which would be a web page in place of the file. A registration writes, so try it only on a test copy of the site, never on the live site, and with a test account that the owner supplies: give the address of the file to an agent and ask it to register. It must finish with a working token.

## What we did here

Accepted. The site has no accounts, so there is nothing to register for. We listed it in our accept file with that reason ([#32](https://github.com/andrewconnell/agentic-rollcall/issues/32)). The steps above are not tested here.
