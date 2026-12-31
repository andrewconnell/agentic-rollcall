---
rule: content-refreshed
description: Use when the newest date that an article states is more than a year old.
applies: Articles and documentation pages. News, research papers and reports belong to their date. An owner whose text is old and still true can accept the warning.
needs: content
---

# Articles are kept up to date

## Fix

The work is a review of the text. A new date on an unreviewed text is false: never change a date alone.

1. List the old articles with their dates, and ask the owner who knows each subject. Start with those that people read most, or that state versions, prices, laws or steps.
1. Read each one against its sources: facts, version numbers, prices, links, commands and pictures. An agent can collect what looks out of date. Give the owner each point that you cannot confirm from a source.
1. Do what the review shows:
   - **Something is wrong or missing:** correct the text. Then set `dateModified`, and the date that the page shows, to the day of that change.
   - **All of it is still true:** leave `dateModified` as it is. The page can say when it was reviewed, and its `WebPage` data can state that day as `lastReviewed`. A scan that reads only the other dates still warns, so the owner accepts the warning.
   - **It belongs to its day,** such as an announcement: leave the text and the date.
   - **A newer article replaces it:** say so at the top with a link, or redirect the old address to the new one.
   - **Nobody needs it:** ask the owner before you remove it.
1. Do not label a guide as `NewsArticle` so that its age does not count.
1. Take both dates from one field of the article, so that what people see and the structured data agree.
1. Agree with the owner on who reviews which articles, and when.

## Check it worked

This prints the dates that a page states for a machine:

```sh
curl -sSfL https://example.com/blog/a-post | tr '\r\n\t' '   ' | grep -oiE '"date(Published|Modified)" *: *"[^"]*"|<time[^>]*>|<meta[^>]*article:(published|modified)_time[^>]*>|<[^>]*itemprop=.?date(Published|Modified)[^>]*>'
```

The newest date of the article is the day on which its text last changed. Dates of related articles can be in the output too. Compare it with the history of the content file, in the repository of the site:

```sh
git log -3 --format='%cs %s' -- content/blog/a-post.md
```

A change of the date without a change of the text is a mistake: put the old date back.

## What we did here

Nothing to do: the site has no articles, so the rule judges no page. The steps above are not tested here.
