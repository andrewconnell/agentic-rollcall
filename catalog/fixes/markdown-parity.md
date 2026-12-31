---
rule: markdown-parity
description: Use when the markdown version of a page lacks text that the HTML page shows.
applies: Documentation sites that serve markdown versions of pages.
needs: content
---

# Markdown and HTML say the same thing

## Fix

1. Compare a reported page with its markdown version and list what is missing.
1. Find the code that makes the markdown. Make it use the same source as the HTML. Do not keep a second copy by hand.
1. Look for what a conversion often drops:
   - panels of tabs and accordions other than the first;
   - callouts, cards and other components;
   - included files, variables and imported snippets;
   - tables and code that a script or an API call adds in the browser.
1. Teach the converter to write each of these: run it after includes are resolved, or give each component a markdown form.
1. If the markdown is made from the HTML, convert the whole main content, and drop only navigation and page chrome.
1. Do not pad the markdown with text that the page does not have.
1. Add a build test that fails when a heading of the HTML is not in the markdown.

At most 10 percent of the words of the main content may be missing. A version with next to none of them fails.

## Check it worked

Take a sentence from the last tab, a callout and the end of the page, and search for each:

```sh
curl -sSL https://example.com/guide/setup.md | grep -F 'a sentence copied from the page'
```

Each one is found. Markup inside a sentence can hide a match, so choose plain text.

## What we did here

Nothing to do: the build makes `index.md` from the same content as the page, and a scan found 2 percent of the words of the home page missing, within the limit.
