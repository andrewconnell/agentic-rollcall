---
rule: bulk-data-kept-out
description: Use when large tables or data blobs make up most of a page that is too long to read.
applies: Documentation sites with generated tables, sample data or embedded files on a page.
needs: content
---

# Bulk data does not swamp a page

## Fix

1. Open each reported page and find the data: tables of 50 or more rows, long JSON samples, and encoded strings such as base64 images.
1. Move the full data to a file of its own, such as CSV or JSON, and link it with its full address. Say what it holds and how large it is.
1. Keep on the page a summary and a short example: a few rows, or one record of the JSON.
1. Turn inline `data:` images into image files.
1. Where a table is generated, change the generator so that it writes the file and the excerpt, and the two stay in step.
1. If readers need the whole table as pages, split it by group into several pages that link to each other.

It is the HTML page that is judged. Hiding the data with CSS or a collapsed box does not remove it from the page. A page warns when such data is over half of more than 50,000 characters of text, and fails above 100,000.

## Check it worked

Open the page and run this in the browser console:

```js
document.body.innerText.length
```

It shows 50000 or less, or the data is no longer most of the page. Each linked data file answers 200.

## What we did here

Nothing to do: the home page holds about 4,300 characters of text.
