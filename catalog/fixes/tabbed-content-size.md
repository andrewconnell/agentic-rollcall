---
rule: tabbed-content-size
description: Use when the panels of tabs and accordions of a page are too long when written out in full.
applies: Documentation sites that use tabs or accordions.
needs: content
---

# Tabbed content stays small when expanded

## Fix

1. Find the reported pages and their tabs and accordions, and the source or component that makes them.
1. Count what all the panels hold together. Up to 50,000 characters pass, and more than 100,000 fail. A reader that turns the page into text gets every panel.
1. See what repeats across panels, such as the same setup text for each language. Write it once, outside the tabs.
1. If the panels are still too long, give each variant a page of its own, such as `/install/linux` and `/install/windows`.
1. Keep a short page that says how the variants differ and links each one. Use real links, not only a script that switches content.
1. Add the new pages to the sitemap and `llms.txt`, and redirect old addresses that move.

Loading panels only on click hides them from agents. Do not use that to pass.

## Check it worked

Open the page and run this in the browser console:

```js
[...document.querySelectorAll('[role=tabpanel], details')].reduce((n, p) => n + p.textContent.length, 0)
```

It shows 50000 or less. It counts nested panels twice and a lone `<details>`, so it can only read too high. Adapt the selector if the site builds its panels in another way.

## What we did here

Nothing to do: the panels on the home page hold under 100 characters.
