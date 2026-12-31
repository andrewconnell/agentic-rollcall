---
rule: document-title
description: Use when a page has no title element, an empty one or more than one.
applies: Every public site.
needs: content
---

# Pages have a descriptive title

## Fix

1. Find which template or component writes the `<head>`, and which pages get no title or a fixed one.
1. Write one `<title>` in the `<head>` of each page, from the page's own data: the subject first, then the site name.

   ```html
   <title>Install the CLI | Example Widgets</title>
   ```

1. Set it in the right place for the stack:
   - **Static-site generator:** the layout, from the front matter title.
   - **CMS:** the title pattern in the theme or SEO settings.
   - **Single-page app:** the server or prerender output must hold the title, not only a script that sets it later.
1. Fill pages that have no title from their main heading. Do not describe what a page does not hold.
1. Remove a second `<title>`, such as one from a plugin beside the theme's.

## Check it worked

```sh
curl -sSfL https://example.com/about | tr '\r\n\t' '   ' | grep -oiE '<title[^>]*>[^<]*'
```

It prints one line with a title that says what this page is about. Run it for another page: the title differs. An inline SVG can have a `<title>` of its own, which is fine.

## What we did here

Nothing to do: each page has its own title, with the site name in it.
