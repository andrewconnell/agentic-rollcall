---
rule: author-attribution
description: Use when an article does not say who wrote it in its structured data.
applies: Articles and posts. Other pages are not judged.
needs: content
---

# Editorial pages name their author

## Fix

1. Find who wrote each article: the author field of the CMS, front matter or a byline. If it is not recorded, ask the owner. Do not guess from the site name or from who committed the file.
1. Use the person who wrote it, or the organization when it publishes in its own name.
1. Show the name on the article, near the title.
1. Add `author` to the article's JSON-LD, in the article template:

   ```json
   {"@context": "https://schema.org", "@type": "BlogPosting", "headline": "How we store widgets",
    "author": {"@type": "Person", "name": "Sam Rivera", "url": "https://example.com/about/sam"}}
   ```

   Sam Rivera is a placeholder. Use `Organization` for an organization, and `url` only for a page that exists.

1. For several authors, give a list.
1. If an SEO plugin writes the article data, set the author there, in place of a second block. Check that it does not print a login name.

## Check it worked

This prints the JSON-LD of an article:

```sh
curl -sSfL https://example.com/blog/a-post | python3 -c 'import json,re,sys; [print(json.dumps(json.loads(b),indent=1)) for b in re.findall(r"(?is)<script[^>]*application/ld\+json[^>]*>(.*?)</script>",sys.stdin.read())]'
```

The article has an `author` with the right name, directly or through an `@id` of an entity with that name. Compare it with the byline.

## What we did here

Nothing to do: the site has no articles. Its pages name their author in the JSON-LD.
