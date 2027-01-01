---
rule: tdmrep
description: Use when a site publishes no TDMRep reservation in a file, a header or a meta element.
applies: Sites whose owner wants to state rights on text and data mining. Others can accept the failure.
needs: decision
---

# A TDMRep declaration is published

## Fix

1. Ask the owner whether they reserve the right to mine the content. This is a legal statement under European Union law, so suggest advice where the rights are not clear. Without an answer, publish nothing.
1. Use `1` to reserve the rights and `0` to say they are not reserved. A policy address is optional. Add one only if a real licensing policy exists there.
1. Choose one way to publish it:
   - **File:** `/.well-known/tdmrep.json`, a JSON array, with the value as a number and not a string.
   - **Header:** `tdm-reservation: 1` on responses, set on the host, CDN or server. In nginx, an `add_header` in a `location` drops the inherited ones. GitHub Pages cannot set headers.
   - **HTML:** `<meta name="tdm-reservation" content="1">` in the head of the pages, from the layout.
1. For a file, check that the build copies the `.well-known` folder. Some tools skip names that start with a dot.

```json
[
  { "location": "/", "tdm-reservation": 1 }
]
```

See https://www.w3.org/community/reports/tdmrep/CG-FINAL-tdmrep-20240510/. It is a community group report, not a W3C standard.

## Check it worked

```sh
curl -sSL https://example.com/.well-known/tdmrep.json
curl -sSL -D - https://example.com/ | grep -i tdm-reservation
```

The first prints the array, or the second prints the header or meta element, with the value the owner chose.

## What we did here

Accepted. The reservation is a legal statement, and the owner chose not to make one. We listed the rule in our accept file with that reason ([#76](https://github.com/andrewconnell/agentic-rollcall/issues/76)). The steps above are not tested here.
