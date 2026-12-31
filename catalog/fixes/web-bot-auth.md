---
rule: web-bot-auth
description: Use when the published key directory for bot signatures is broken or has the wrong media type.
applies: Only sites whose owner sends bots or agents to other sites. Other sites need nothing.
needs: decision
---

# Bots the site runs can be verified

## Fix

1. Ask the owner whether the site or its service sends automated requests to other sites. If not, remove the directory that is there: with no bot behind it, it is untrue.
1. Read the current draft, `draft-ietf-webbotauth-httpsig-protocol`, for the path, the media type and how requests are signed. It can change.
1. The bot must sign its requests with HTTP Message Signatures, and each one carries a `Signature-Agent` header that points to the directory. Use a library or the platform's signing feature. Verifiers differ on the form of that header, so check theirs.
1. Serve the public keys at `/.well-known/http-message-signatures-directory` as a JSON Web Key Set: an object with a `keys` array, each key with its `kty`.
1. Send it as `application/http-message-signatures-directory+json`, with status 200 and no redirect. Set the type in the host's header settings or in the route. GitHub Pages cannot set it.
1. A verifier may want more. Cloudflare wants the directory response signed, one signature for each key, and the bot registered. A plain static file cannot do that, so use a route or a Worker. Appendix B of the draft describes the signature.
1. Publish public keys only. A private key, such as the `d` member of a JWK, must never be in the file or the repository.

```json
{ "keys": [ { "kty": "OKP", "crv": "Ed25519", "x": "<public key in base64url>" } ] }
```

See https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/.

## Check it worked

```sh
curl -sS -D - https://example.com/.well-known/http-message-signatures-directory
```

The status is 200, the type is the one above, and the keys have no `d` member.

## What we did here

Nothing to do: the project site sends no bots, and has no key directory.
