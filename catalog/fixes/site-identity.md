---
rule: site-identity
description: Use when the structured data of the home page does not name the site or the organization behind it.
applies: Every public site. A personal site can name a person.
needs: content
---

# Structured data identifies the site

## Fix

1. Find the real name of the site and of the organization or person behind it, and the address of the home page. Ask the owner if the site does not say.
1. Add JSON-LD to the home page, in the home template or the SEO setting of the CMS:

   ```html
   <script type="application/ld+json">
   {"@context": "https://schema.org", "@graph": [
     {"@type": "Organization", "@id": "https://example.com/#organization",
      "name": "Example Widgets", "url": "https://example.com/"},
     {"@type": "WebSite", "@id": "https://example.com/#website", "url": "https://example.com/",
      "name": "Example Widgets", "publisher": {"@id": "https://example.com/#organization"}}
   ]}
   </script>
   ```

1. Add `logo` (for a person, `image`), `sameAs` and contact details only where true. `sameAs` lists only profiles that the owner holds.
1. For a personal site, use `Person` in place of `Organization`. A shop or local business can use a narrower type, such as `OnlineStore` or `LocalBusiness`.
1. If an SEO plugin already writes such data, set its name fields instead of adding a second block.

## Check it worked

```sh
curl -sSfL https://example.com/ | python3 -c 'import json,re,sys; [print(json.dumps(json.loads(b),indent=1)) for b in re.findall(r"(?is)<script[^>]*application/ld\+json[^>]*>(.*?)</script>",sys.stdin.read())]'
```

An `Organization`, `WebSite` or `Person` entity has the right `name`. Then use https://validator.schema.org/.

## What we did here

Nothing to do: the home page has a `WebSite` with the name of the project and a `Person` as publisher.
