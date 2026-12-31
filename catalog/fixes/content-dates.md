---
rule: content-dates
description: Use when an article gives no publication or modification date that a program can read.
applies: Articles, posts and documentation pages. Other pages are not judged.
needs: content
---

# Editorial pages state their dates

## Fix

1. Find where the dates are recorded: the content management system, front matter, or the history of the content file.
1. Use the real dates. Never use the date of the build or of today, and do not change the modified date for a new deploy. If no date is recorded, ask the owner, or leave the page without one.
1. Show the date on the article with a `time` element, in the article template:

   ```html
   <p>Published <time datetime="2025-03-14">14 March 2025</time></p>
   ```

1. Put the same dates in the article's JSON-LD, in ISO 8601 form:

   ```json
   {"@context": "https://schema.org", "@type": "BlogPosting", "headline": "How we store widgets",
    "datePublished": "2025-03-14", "dateModified": "2025-06-02"}
   ```

1. Set `dateModified` only when the content changed. Leave it out if you do not know.
1. In a static-site generator, set the date in front matter or take it from the content's commit history. A shallow clone in the build gives wrong history, and the first commit of a file can be the day it moved from another system, not of publication.

## Check it worked

```sh
curl -sSfL https://example.com/blog/a-post | tr '\r\n\t' '   ' | grep -oE '"date(Published|Modified)" *: *"[^"]*"|<time[^>]*datetime="[^"]*"'
```

It prints the dates that the page shows, not the day of the last deploy.

## What we did here

Nothing to do: the site has no articles, so the rule judges no page.
