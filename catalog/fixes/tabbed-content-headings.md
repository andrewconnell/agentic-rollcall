---
rule: tabbed-content-headings
description: Use when several tabs of a page repeat the same heading and it does not name the tab.
applies: Documentation sites with headings inside tabs.
needs: content
---

# Headings inside tabs name their variant

## Fix

1. Find the reported tabs and the source that makes them.
1. In each panel, put the name of the tab in each heading that also stands in other panels. Use the same word as the tab label.
   - Before: `Install` in the tabs `Python` and `Go`.
   - After: `Install for Python` and `Install for Go`.
1. Change the headings in the source. If a component or template writes them, pass it the label of the tab.
1. A heading that only one tab has can stay. So can one that already names its tab as a whole word.
1. Changed headings change their anchors. Update links that point to them.
1. Where a heading in a panel is only a small label, make it plain text instead of a heading.

Some repeats are allowed: up to a quarter of the headings in tabs. More than half fail, when two or more different headings repeat.

## Check it worked

Open the page and run this in the browser console:

```js
[...document.querySelectorAll('[role=tabpanel] :is(h1,h2,h3,h4,h5,h6)')].map(h => h.textContent)
```

Each heading that would repeat now names its variant.

## What we did here

Nothing to do: the tabs on the home page have no headings in their panels.
