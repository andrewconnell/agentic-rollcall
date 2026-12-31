---
rule: semantic-landmarks
description: Use when a page does not mark its main content with a main element or role.
applies: Every site with web pages.
needs: content
---

# Page regions use semantic elements

## Fix

1. Read the page layout and see which elements wrap the header, the navigation, the content and the footer.
1. Wrap the content that is particular to the page in one `<main>`, in the layout or template. Keep the site header, menus and footer outside it. A page has no more than one visible `<main>`.
1. Use `<header>`, `<nav>`, `<aside>` and `<footer>` for the other regions, in place of a `<div>`. Add a role only when you cannot change the element.
1. Where a page has several `<nav>` elements, name each one:

   ```html
   <nav aria-label="Primary">...</nav>
   <nav aria-label="Breadcrumb">...</nav>
   <main>...</main>
   ```

1. Check the styles: a selector that names the old `div` may need the new element.
1. In a CMS or hosted builder, this is the theme. If you cannot edit it, tell the owner.

## Check it worked

```sh
curl -sSfL https://example.com/ | tr '\r\n\t' '   ' | grep -oiE '<(main|nav|header|footer|aside)( [^>]*)?>'
```

It prints one `<main>`, and each of several `<nav>` elements has its own name. Then view the page: it looks as before.

## What we did here

Nothing to do: each page has one `<main>` and named `<nav>` elements.
