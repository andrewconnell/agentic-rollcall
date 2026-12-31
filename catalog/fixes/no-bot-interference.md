---
rule: no-bot-interference
description: Use when a few requests in a row get a challenge, a 403, a 429 or no answer.
applies: Public sites that agents read page by page.
needs: server
---

# Repeated requests are not blocked

## Fix

1. Find the layer that stops the requests. Look at the headers of the refused response (such as `cf-mitigated` from Cloudflare), and at the firewall and server logs.
1. Change that layer:
   - **CDN or host:** the rate limit rules, the bot protection and any attack mode. Ask the owner before you relax bot protection or turn an attack mode off: it may be on because of an attack.
   - **Server:** `limit_req` in nginx, or the rate limit middleware of the app.
   - **Plugin:** the crawl limits of a security plugin.
1. Set the limit high enough that a reader can fetch some ten pages one after another, with no pause. Keep strict limits on sign-in, forms and costly API routes.
1. When a limit is reached, answer 429 with a `Retry-After` header that gives the seconds to wait. Do not send a CAPTCHA or a script challenge, which an agent cannot solve.

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 30
```

A `Retry-After` header alone is not enough to pass. The ordinary burst must be answered.

## Check it worked

```sh
for i in 1 2 3 4 5 6 7 8 9 10; do curl -sSL -o /dev/null -w '%{http_code} ' https://example.com/; done; echo
```

It prints 200 ten times. Run it again with addresses of other pages.

## What we did here

Nothing to do: ten requests in a row for one page of the site each got status 200.
