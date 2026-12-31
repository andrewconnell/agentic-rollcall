---
rule: openapi-works
description: Use when an operation in the OpenAPI document answers with another status or media type than the document says.
applies: Sites that publish an OpenAPI document for an API that answers on the same site.
needs: server
---

# The API behaves as its OpenAPI document says

## Fix

1. Take the operation from the scan and send it once, as in the check below. Choose one that uses GET, needs no sign-in and changes nothing.
1. Compare the full address with the code. The API answers at the address in `servers` followed by the path. A missing prefix such as `/api` in `servers`, another version or a staging host is the most common cause.
1. Decide which of the two is right, the API or the document. Look at the code, its tests and the clients that use it. When it is not clear, ask the owner. People may depend on what the API does now.
   - **The document is wrong:** correct it in the source of its generator.
   - **The API has the fault:** correct the code, with a test.
   - **The operation is gone:** remove it from the document. Do not bring it back to pass.
1. If a web page answers, a rewrite for the site catches the path before the API does. Put the rule for the API ahead of it.
1. If the answer is 401 or 403, the operation needs a sign-in that the document leaves out. Add it under `security`, with its scheme in `securitySchemes`. Never open the operation instead.
1. If the answer has another media type, state the one that the API sends, or send the documented one.
1. Document each status that the operation can return, or a `default` response for the errors.
1. Add a test to the build that starts the API with test data, sends the documented requests and compares the answers with the document. Point it at a test copy and never at production, because it can also send requests that change data.

## Check it worked

Replace `/api` with the path in `servers`, and `/orders` with the path of the operation. The first command prints what the document promises, and the second what the API does:

```sh
curl -sSfL https://example.com/openapi.json | jq -c '.servers, (.paths["/orders"].get.responses | map_values(.content // {} | keys))'
curl -sS -o /dev/null -w '%{http_code} %{content_type}\n' -H 'Accept: application/json' https://example.com/api/orders
```

The status of the second is a key in the first, and its media type is in the list for that key. A key `2XX` or `default` covers it too. An empty list can mean that the response is a reference: look it up. A parameter such as `charset` after the media type makes no difference. A redirect counts as another answer, so correct the address in the document.

## What we did here

Not done here: the project site has no API, so there is nothing to compare. The steps above are not tested here.
