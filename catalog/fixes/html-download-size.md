---
rule: html-download-size
description: Use when the HTML document of a page is very large in bytes, before any conversion.
applies: Every public site. An owner can accept the failure for a page that has to embed its data.
needs: content
---

# HTML pages are small to download

## Fix

1. Save the HTML and find what takes the space. Sort the inline `<script>`, `<style>`, `<svg>` and `data:` values by length.
1. Move inline images (`data:` addresses) and large inline SVG to files that the page links.
1. Move inline styles and scripts to `.css` and `.js` files. Bundlers have a size below which they inline an asset: lower it. Leave JSON-LD, import maps, speculation rules and a small script that sets the theme before the first paint in the page.
1. Look at the state data that a framework writes into the page for hydration. Pass to the page only the fields that it shows, not whole records. Fetch large data sets when they are needed.
1. Send each piece of content once, without hidden copies for other screen sizes.
1. Change the template or the build config, not the built files. If a CMS theme or plugin adds the bytes, change its setting or tell the owner which one it is.

## Check it worked

```sh
curl -sSfL https://example.com/ | wc -c
```

This is the size of the document without compression. It prints 1000000 or less. Then load the page in a browser and confirm that it looks and works as before.

## What we did here

Nothing to do: each page of the site is under 50,000 bytes.
