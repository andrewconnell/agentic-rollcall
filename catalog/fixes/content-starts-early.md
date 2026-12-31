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
1. Shorten what stays before the content. For a mega menu, keep the top level in the page, and link each entry to a page that lists the rest.
1. Move large inline styles to a file that the `<head>` links, inline scripts to files with `defer`, and large inline SVG to files. Leave JSON-LD, import maps, speculation rules and a small script that sets the theme before the first paint in the page.
1. In a CMS or a hosted builder, this is the theme or page template. If you cannot edit it, tell the owner.

## Check it worked

This measures what stands before `<main>`:

```sh
curl -sSfL https://example.com/ | python3 -c 'import re,sys; h=sys.stdin.read(); m=re.search(r"(?i)<main[\s>]",h); f=lambda s: len(" ".join(re.sub(r"(?is)<(script|style|noscript|template|svg|head)\b.*?</\1\s*>|<!--.*?-->|<[^>]+>"," ",s).split())); print(f(h[:m.start()]),"of",f(h),"characters of text,",m.start(),"characters of HTML") if m else print("no <main>")'
```

The first number is 2000 or less, or at most a tenth of the second. The third is below 100000.

## What we did here

Nothing to do: about 120 characters of text stand before `<main>` on each page.
