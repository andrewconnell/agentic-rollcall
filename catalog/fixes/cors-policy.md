---
rule: cors-policy
description: Use when an API sends no CORS header, or lets every origin read answers that use the visitor's credentials.
applies: Sites with an API that scripts on other sites may call. An API that only servers or its own site call can accept the rule.
needs: headers
---

# The API states which origins may call it

## Fix

1. Ask the owner who may call the API from a browser on another site: nobody, a few known sites, or everybody. Look also at how callers sign in. An API that reads a cookie is never one for everybody.
1. Find what sends the header now: the code, a middleware, the gateway or the CDN. Only one of them should send it, because a browser refuses a response that has it twice.
1. Apply the answer of the owner:
   - **Nobody:** send no CORS header. This is the safe default. The scan warns about it, and the owner accepts the rule.
   - **A few sites:** compare the `Origin` header with a fixed list, as whole strings. When it is in the list, send it back in `Access-Control-Allow-Origin`, and add `Vary: Origin` to every answer. When it is not, send no such header. The scan asks from an unknown origin, so it can still warn: accept that.
   - **Everybody:** send `Access-Control-Allow-Origin: *`, only for data that is public without a sign-in, and without `Access-Control-Allow-Credentials`.
1. If the API sends back any origin that asks and also `Access-Control-Allow-Credentials: true`, correct this first. Every site that a visitor opens can then read the API as that visitor. Tell the owner that it was open.
1. Send `Access-Control-Allow-Credentials: true` only to origins in the list, and only when a cookie is really needed.
1. Do not allow the origin `null`, and do not test with "ends with" or a loose pattern: `evil-example.com` ends with `example.com`.
1. Set it for the paths of the API only, not for the whole site. In `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers`, name what callers use.
1. CORS is no access control. It only tells browsers which scripts may read an answer, so keep every sign-in check.

## Check it worked

Use an operation that changes nothing. Ask once from an unknown origin:

```sh
curl -sS -o /dev/null -D - -H 'Origin: https://other.example' https://example.com/api/orders | grep -iE '^(HTTP/|content-type:|access-control-|vary:)'
```

The first line is 200 and the media type is that of the API. Otherwise the answer says nothing about CORS.

- **Everybody:** `access-control-allow-origin: *`, and no line with `credentials`.
- **Nobody, or a few sites:** no `access-control-allow-origin` line. For a list, run it again with an origin from the list: it prints that origin and `vary: Origin`.

It never prints `https://other.example`.

## What we did here

Not done here: the project site has no API. The steps above are not tested here.
