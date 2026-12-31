---
rule: structured-data-valid
description: Use when a JSON-LD block does not parse or an entity lacks a basic property.
applies: Every site that publishes JSON-LD. A site without any has nothing to fix here.
needs: content
---

# Structured data is valid

## Fix

1. Find every `<script type="application/ld+json">` block in the page and note which part of the site writes each one: a template, an SEO plugin, a CMS setting or a tag manager.
1. Build each block from an object with a JSON serializer, never by joining strings. A template that escapes for HTML writes `&quot;` into the block and breaks it. In the output, escape `<` as `\u003c`, so that no value can close the script element:

   ```js
   const json = JSON.stringify(data).replace(/</g, '\\u003c');
   ```

1. Give each block `"@context": "https://schema.org"`, and each entity an `@type`.
1. Fill the basic properties from the content of the page: a `name` for a site, organization, person or product; a `headline` for an article; `acceptedAnswer` for a question; a price for an offer; `mainEntity` for a `FAQPage`; `itemListElement` for a `BreadcrumbList`; `name` and `startDate` for an event.
1. If a value is unknown, leave the entity out or ask the owner. Do not invent it.
1. If two plugins write the same data, turn one off.

## Check it worked

This prints each block, and stops with an error at one that is not JSON:

```sh
curl -sSfL https://example.com/ | python3 -c 'import json,re,sys; [print(json.dumps(json.loads(b),indent=1)) for b in re.findall(r"(?is)<script[^>]*application/ld\+json[^>]*>(.*?)</script>",sys.stdin.read())]'
```

If it prints nothing, the page has no JSON-LD. Then paste the address into https://validator.schema.org/ and confirm that it reports no errors.

## What we did here

Nothing to do: the pages parse as JSON, one `@graph` block each, written from an object with `<` escaped.
