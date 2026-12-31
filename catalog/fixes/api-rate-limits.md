---
rule: api-rate-limits
description: Use when the responses of an API have no headers that state its limit and what is left of it.
applies: Sites with an API that limits its callers. An API without a limit has nothing to state, and its owner can accept or exclude the rule.
needs: headers
---

# API responses state their rate limits

## Fix

1. Find the limit that is in force now: in the gateway, the CDN, a middleware or the code. If there is none, state none. Whether to add one is a choice for the owner. Do not change a limit for this rule.
1. Look for a setting of that gateway or library which sends the headers. Many have one. The part that counts the requests must write them, because only it knows what is left.
1. Send both headers of the IETF draft. This entry follows version 12 of November 2026. Names changed between versions, so read the current one at https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/.

   ```text
   RateLimit-Policy: "default";q=100;w=60
   RateLimit: "default";a=72;w=25
   ```

   - `"default"` is a name for the limit, and the same in both.
   - `q` is the quota, and `w` in the first header its window in seconds: here, 100 requests in 60 seconds.
   - `a` is what is left, and `w` in the second header is the number of seconds for which that holds.
1. If a library sends only `X-RateLimit-Limit` and `X-RateLimit-Remaining`, that is fine too. Send both and not one of them. Keep the headers that clients read today.
1. Take `a` from the counter for this caller. A fixed number is false.
1. Send them on successful answers as well as on 429, but not on redirects. With 429, `Retry-After` names a moment at or after the one when the window closes.
1. State the limit for the caller, not the capacity of the whole system. That number helps an attacker.
1. If a cache stores the answers, one caller gets the numbers of another. Add the headers after the cache, or leave them out of cached answers.
1. For browser clients on other origins, name the headers in `Access-Control-Expose-Headers`. Otherwise their scripts cannot read them.

## Check it worked

Use an operation that needs no sign-in and changes nothing:

```sh
for i in 1 2; do
  curl -sS -o /dev/null -D - https://example.com/api/orders | grep -iE '^(HTTP/|(x-)?rate-?limit|retry-after:)'
done
```

Both answers show the quota and what is left. The number that is left goes down, or starts again when a new window begins. The quota is the one in your settings. Two requests are enough: do not send many to reach the limit on the live site.

## What we did here

Not done here: the project site has no API. The steps above are not tested here.
