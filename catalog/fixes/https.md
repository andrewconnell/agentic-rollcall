---
rule: https
description: Use when a site is served over plain HTTP, its certificate is not accepted, or http addresses do not redirect to https.
applies: Every site.
needs: server
---

# The site uses HTTPS

## Fix

1. Find which host names the site answers on, such as the bare domain and `www`. Test each one with `http://` and `https://`.
1. Get a certificate that covers every one of those names:
   - **Managed host or CDN:** add each name as a custom domain and let the service issue the certificate. Check that the DNS records point where the service says.
   - **Own server:** use an ACME client such as Certbot, or a server such as Caddy that does this itself. Send the full chain, not only the leaf certificate.
1. Make renewal automatic, and test it with the dry run of the client.
1. Redirect every `http://` request to the same path on `https://` with status 301 or 308:
   - **GitHub Pages:** turn on **Enforce HTTPS** in the Pages settings.
   - **Cloudflare:** turn on **Always Use HTTPS**.
   - **nginx:** `return 301 https://$host$request_uri;` in the server block for port 80.
1. Change links and resources in the pages from `http://` to `https://`.

Do not send a redirect from HTTPS back to HTTP.

## Check it worked

```sh
curl -sSI https://example.com/ | head -n 1
curl -sSI http://example.com/ | grep -iE '^(HTTP|location)'
```

The first command prints a status line and no certificate error. The second shows a 301 or 308 to an `https://` address. Repeat both for `www`.

## What we did here

Nothing to do: the site is served over HTTPS, and its `http://` address answers 301 to the `https://` one.
