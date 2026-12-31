---
rule: structured-data-page-type
description: Use when an article or product page has no structured data that says what it is.
applies: Sites with articles, products or services. A site without such pages has nothing to fix here.
needs: content
---

# Structured data describes the main content

## Fix

1. Decide what each template really shows: an article, a product, a service or something else. Choose the schema.org type that is true, such as `BlogPosting`, `NewsArticle`, `TechArticle`, `Product` or `Service`.
1. Add one JSON-LD block to that template, filled from the same data as the page. Most CMS platforms and SEO plugins have a setting for the type of a content type: use it if so.

   ```html
   <script type="application/ld+json">
   {"@context": "https://schema.org", "@type": "BlogPosting", "headline": "How we store widgets"}
   </script>
   ```

1. Add only properties whose values the page shows: dates and authors of an article, price and availability of a product.
1. Never add ratings, reviews, prices or authors that the page does not show.
1. Build the block with a JSON serializer and escape `<` as `\u003c`.
1. Check one page of each template, not only the home page.

## Check it worked

This prints the types in the JSON-LD of a page:

```sh
curl -sSfL https://example.com/blog/a-post | tr -d '\r\n\t' | grep -oE '"@type" *: *("[^"]+"|\[[^]]*\])'
```

It includes the type that fits the page. Then paste the address into https://validator.schema.org/.

## What we did here

Nothing to do: the home page describes a `SoftwareApplication`. The site has no articles or products.
