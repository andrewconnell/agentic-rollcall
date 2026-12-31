---
rule: heading-order
description: Use when a page has no h1, more than one, or a heading level that is skipped.
applies: Sites with pages worth reading.
needs: content
---

# Headings follow a clear order

## Fix

1. List the headings of the page in order, with their levels.
1. Give each page one `<h1>` that names its subject. Below it, go down one level at a time: `<h2>`, then `<h3>`. Going back up several levels is fine.
1. Where a level was chosen for its size, change the level and keep the look with a class or style:

   ```html
   <h2 class="text-small">Related guides</h2>
   ```

1. Look at components that fix their own level, such as cards, sidebars and footers. Let the caller set the level, or use a plain styled element when the text is no heading.
1. Text that is not a heading, such as a tagline or a price, should not be in a heading element.
1. In content files, fix the levels in the source. A layout that prints the page title as `<h1>` means the content must start at level 2.

## Check it worked

This prints the heading levels of a page, in order:

```sh
curl -sSfL https://example.com/ | tr '\r\n\t' '   ' | grep -oiE '<h[1-6][ >]' | tr -dc '1-6\n'
```

There is exactly one `1`, and no number is more than one higher than the line before it.

## What we did here

Nothing to do: each page has one `<h1>` and skips no level.
