---
rule: listing-structured-data
description: Use when a category, tag or collection page shows entries that its structured data does not list.
applies: Sites with pages that list articles or products. A page that is not a list has nothing to fix here, and its owner can accept the failure.
needs: content
---

# Listing pages describe their list

## Fix

1. Find each template that lists entries: categories, tags, collections, archives. Look at the page source for what a plugin or a theme already writes, and extend that instead of adding a second list.
1. If the page is not a list, such as a product page with related products, change nothing and tell the owner.
1. Add one JSON-LD `ItemList` to the template. Fill it from the same query that draws the page, so that the two cannot differ:

   ```html
   <script type="application/ld+json">
   {"@context": "https://schema.org", "@type": "CollectionPage", "name": "Widget guides",
    "mainEntity": {"@type": "ItemList", "itemListElement": [
      {"@type": "ListItem", "position": 1, "url": "https://example.com/guides/store", "name": "Store a widget"},
      {"@type": "ListItem", "position": 2, "url": "https://example.com/guides/clean", "name": "Clean a widget"}
    ]}}
   </script>
   ```

1. List only the entries that this page shows, in the order it shows them. On page 2 of a category, list the entries of page 2. Do not list entries that load only after a click.
1. An address and a name for each entry are enough. Add a price, a rating or a date only when the page shows it.
1. Add `numberOfItems` only when you know the size of the whole list: it does not count this page alone.
1. For the front page of a blog, a `Blog` that names its posts in `blogPost` also describes the list.
1. Write the block with a JSON serializer and escape `<` as `\u003c`. A category without entries needs no list.

## Check it worked

This prints each list of a page and the entries in it:

```sh
curl -sSfL https://example.com/guides/ | python3 -c '
import json,re,sys
found=0
def many(v): return v if isinstance(v,list) else [v]
def walk(n):
  global found
  if isinstance(n,list): [walk(x) for x in n]
  if not isinstance(n,dict): return
  for t in many(n.get("@type")):
    t=re.split("[/:#]",str(t))[-1]
    e=[x for x in many(n.get({"ItemList":"itemListElement","Blog":"blogPost"}.get(t,""))) if x]
    if e: found=1; print(t,len(e))
    for x in e:
      i=x.get("item",x) if isinstance(x,dict) else x
      print(" ",(x.get("url") or i.get("url") or i.get("@id") or i.get("name") or i.get("headline")) if isinstance(i,dict) else i)
  walk(list(n.values()))
for b in re.findall(r"(?is)<script[^>]*application/ld\+json[^>]*>(.*?)</script",sys.stdin.read()): walk(json.loads(b))
if not found: sys.exit("no list with entries")'
```

The addresses are those of the entries on the page, in the same order. Look at one page of each template, and at a second page of a list. Then paste the address into https://validator.schema.org/.

## What we did here

Nothing to do: the site has no page that lists articles or products. The steps above are not tested here.
