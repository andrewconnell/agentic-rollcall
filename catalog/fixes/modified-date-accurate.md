---
rule: modified-date-accurate
description: Use when the modification date of a page changes with every build, or stays the same after its text has changed.
applies: Articles and documentation pages that state a modification date. A page that states none is outside this rule.
needs: content
---

# The modification date follows the content

## Fix

1. Find each place that states the date: `dateModified` in the structured data, a `time` element, the meta element `article:modified_time`, and `lastmod` in the sitemap. Find where the template takes each one from.
1. Look for a source that is not the content: the time of the build or the deployment, today's date, the time stamp of a file (a fresh checkout sets it anew), or the "last saved" of a CMS that also changes with a tag or a layout.
1. Take all the places from one source that follows the text:
   - **A field of the article** that its author sets when the text changes. This is the clearest.
   - **The history of the content file,** when each file holds one page. The build then needs the full history: a shallow clone gives wrong dates. A commit that only moves or formats files gives a false date too.
1. Agree with the owner on what counts as a change. Corrected facts and new sections do. A new menu, another design or a build does not.
1. Write the date in ISO 8601 form, such as `2025-06-02` or `2025-06-02T09:30:00+02:00`. It is never earlier than `datePublished` or later than today.
1. Correct dates that are wrong now from the history of the text. Where nobody knows the day, leave `dateModified` out. Do not guess it, and do not set it to today.

## Check it worked

This prints the dates of a page that a machine can read:

```sh
curl -sSfL https://example.com/blog/a-post | tr '\r\n\t' '   ' | grep -oiE '"date(Published|Modified)" *: *"[^"]*"|<time[^>]*>|<meta[^>]*article:(published|modified)_time[^>]*>'
```

1. Keep the output, and run it again after the next deploy that leaves the text as it is: the output is the same. Do not deploy only to test this.
1. After the next real change of the text it has the day of that change, in every place.

This counts the dates in a sitemap. One day for nearly all pages points to the date of a build:

```sh
curl -sSfL https://example.com/sitemap.xml | tr -d '\r\n\t ' | grep -oE '<lastmod>[0-9-]{10}' | sort | uniq -c | sort -rn | head
```

It prints nothing for a sitemap without `lastmod`, which is no error. An audit service of your choice that keeps copies of the pages can compare the two over time.

## What we did here

Nothing to do: the pages of the site state no modification date, and its sitemap has no `lastmod`.
