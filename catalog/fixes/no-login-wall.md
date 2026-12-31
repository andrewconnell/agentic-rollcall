---
rule: no-login-wall
description: Use when a page asks for a sign-in, answers 401 or 403, or shows little more than a password form.
applies: Pages that are meant to be public. An owner can accept the failure for accounts, members areas and paid content.
needs: decision
---

# Pages open without signing in

## Fix

1. List the pages that were reported. Ask the owner which of them are meant to be read by anyone.
1. For account areas, paid content and private data, change nothing. Never open them to pass. The owner accepts the rule, or takes those pages out of the scan.
1. For a page that is meant to be public, find what asks for the login:
   - **Host or CDN:** password protection of a site or a preview, or an access policy. If the scanned address is a preview or a staging site, scan the public address.
   - **Framework:** authentication middleware whose path pattern takes in more than it needs, or a route guard.
   - **CMS:** the visibility setting of the page, or a membership plugin.
   - **Server:** `auth_basic` in nginx, or `Require` lines in Apache.
1. Exempt only the public paths. Keep the protection on everything else, and test that it still works.
1. If the page is public but shows only a sign-in form, render its content in the HTML and move the form aside.

A status of 403 can also come from bot protection. Check that before you change a login.

## Check it worked

```sh
curl -sSL -o /dev/null -w '%{http_code} %{url_effective}\n' https://example.com/docs/
```

It prints 200 and the address of the page, not of a sign-in page. Open the address in a private window: the content shows without a login.

## What we did here

Nothing to do: the site is static, on GitHub Pages, and has no accounts or login.
