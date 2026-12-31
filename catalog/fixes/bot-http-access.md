---
rule: bot-http-access
description: Use when a request that names itself as a crawler gets a refusal or a challenge and a plain request gets the page.
applies: Public sites that want bots to read them. An owner who refuses this kind of bot on purpose can accept the failure.
needs: server
---

# Bots get a normal response

## Fix

1. Ask the owner which bots may read the site. The test request names itself `GPTBot`, a crawler that collects training data. If the owner refuses it, stop and accept the rule.
1. Find what refuses the request. The response headers and the logs name the layer.
   - **CDN:** its bot settings, such as a switch that blocks AI crawlers or challenges automated traffic, and its firewall rules.
   - **Host or platform:** its firewall or attack protection settings.
   - **Plugin or app code:** a security plugin, or middleware that tests the `User-Agent` header.
   - **Server:** a rule such as an nginx `if ($http_user_agent ~* ...)` or an Apache `RewriteCond`.
1. Change only the rule that refuses the wanted bots. Turning a whole protection off is a choice for the owner, so ask first.
1. Where the CDN can verify a bot's identity (published IP addresses, reverse DNS or a signed request), allow the verified bot and keep refusing others that borrow its name.
1. On Cloudflare, a custom rule cannot skip Bot Fight Mode. The choices are to turn that mode off for the whole domain, to use a plan whose bot settings allow exceptions, or to accept the rule. Ask the owner.

A refusal in `robots.txt` is a different rule. It does not change the status of a response.

## Check it worked

```sh
curl -sSL -o /dev/null -w '%{http_code}\n' -A GPTBot https://example.com/
```

It prints a status below 400. If the site admits only verified bots, this request from your address is still refused. Then confirm in the logs that the real crawler gets through, and accept the rule.

## What we did here

Nothing to do: the site is on GitHub Pages, and a request with the name `GPTBot` got status 200.
