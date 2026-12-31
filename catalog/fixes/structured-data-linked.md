---
rule: structured-data-linked
description: Use when the structured data of a page holds several entities that do not point to each other.
applies: Sites with JSON-LD. A page with one entity has nothing to fix here.
needs: content
---

# Structured data entities refer to each other

## Fix

1. List the entities in the JSON-LD of the page and which one relates to which, such as an article and its publisher.
1. Give each a stable `@id`: the page or site address plus a fragment, such as `https://example.com/#organization`. Use the same `@id` for the same thing on every page, and never a random or build-time value.
1. Point to an entity with `{"@id": "..."}` instead of repeating it:

   ```json
   {"@context": "https://schema.org", "@graph": [
     {"@type": "Organization", "@id": "https://example.com/#organization", "name": "Example Widgets", "url": "https://example.com/"},
     {"@type": "WebSite", "@id": "https://example.com/#website", "url": "https://example.com/",
      "name": "Example Widgets", "publisher": {"@id": "https://example.com/#organization"}}
   ]}
   ```

1. Link only relations that are true, with a property that fits, such as `publisher`, `author` or `isPartOf`.
1. Change the template or the plugin setting that writes the data. If two plugins write separate graphs, keep one or make their `@id` values agree.

## Check it worked

```sh
curl -sSfL https://example.com/ | tr -d ' \t\r\n' | grep -oE '\{"@id":"[^"]+"\}|"@id":"[^"]+"' | sort | uniq -c
```

A reference prints with braces, and its address also appears as the `@id` of an entity. Then paste the address into https://validator.schema.org/ and see that the entities nest.

## What we did here

Nothing to do: the entities of each page point to each other by `@id`.
