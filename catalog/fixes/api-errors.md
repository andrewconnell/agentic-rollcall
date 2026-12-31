---
rule: api-errors
description: Use when an API answers an error with a web page, plain text or an empty body instead of JSON problem details.
applies: Sites with an HTTP API.
needs: server
---

# API errors are structured

## Fix

1. Run the check below, which asks for an address that the API does not have. Find what answers: the API's own code, its framework, a gateway or CDN, or the website.
1. Look for the framework's support for problem details, the format of RFC 9457. Many have a setting or an official package. If there is none, add one handler for all errors, and not one in each route.
1. Answer each error with its real status, the media type `application/problem+json`, and a body such as this:

   ```json
   {
     "type": "about:blank",
     "title": "Not Found",
     "status": 404,
     "detail": "There is no order with this id."
   }
   ```

   - `status` equals the status of the response.
   - `type` is an address that names the kind of problem. Use `about:blank` when the status says enough. Use an address of your own only for a kind that you document.
   - `detail` says what the caller can correct.
1. Keep the status codes that the API sends today. A caller may rely on them, and on the fields of today's error body too. If the body changes, ask the owner. Extra members are allowed, so the old fields can stay beside the new ones.
1. Cover the errors that never reach your handler: an unknown path, a wrong method and a body that does not parse. Cover a missing sign-in and the pages of the gateway or CDN too. Limit this to the path of the API, so that people still get a web page on the website.
1. Give away nothing internal: no stack trace, file path, query, host name or library version, and no hint whether an account exists. Write those to the log, and give the caller an id to quote.
1. Describe the format in the OpenAPI document too, if there is any.

## Check it worked

Replace `/api` with the path of your API:

```sh
curl -sS -w '\n%{http_code} %{content_type}\n' -H 'Accept: application/problem+json' https://example.com/api/no-such-address
```

It prints the JSON object, then `404 application/problem+json`. The body names no file, line or library. A 200 means that the API hides the error, or that the website answers. Run the tests of the clients that you have against a test copy of the API, never on the live site, because they can change data.

## What we did here

Not done here: the project site has no API. The steps above are not tested here.
