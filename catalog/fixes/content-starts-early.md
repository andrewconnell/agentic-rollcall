---
rule: content-starts-early
description: Use when long menus, styles or scripts come before the real content of a page.
applies: Sites with pages worth reading. An owner can accept the failure for a page that is mainly navigation.
needs: content
---

# Content starts near the top

## Fix

1. Read the HTML from the top and note what comes before the first heading of the content.
1. Put one `<main>` element around the content of the page, in the layout or template.
1. Move large menus, sidebars and promotions after `<main>` in the source. CSS grid or flex `order` can keep the look, but keyboard and screen reader order follows the source. Keep a skip link and the main navigation where people expect them.
1. Shorten what stays before the content. Load a mega menu when it opens, or keep only the top level in the page.
1. Move inline scripts, styles and SVG out of the start of the document into files or the end of the body.
1. In a CMS or a hosted builder, this is the theme or page template. If you cannot edit it, tell the owner.

## Check it worked

This prints how many characters of text stand before `<main>`:

```sh
curl -s https://example.com/ | python3 -c 'import re,sys; h=sys.stdin.read(); i=h.find("<main"); t=re.sub(r"(?is)<(script|style|noscript|template|svg|head)\b.*?</\1\s*>|<!--.*?-->|<[^>]+>"," ",h[:max(i,0)]); print("no <main>" if i<0 else len(" ".join(t.split())))'
```

It prints 2000 or less, or at most a tenth of all the text on the page.

## What we did here

Nothing to do: about 120 characters of text stand before `<main>` on each page.
