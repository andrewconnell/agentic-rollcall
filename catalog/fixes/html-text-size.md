---
rule: html-text-size
description: Use when a page holds so much text that an agent can cut it off.
applies: Sites with long pages, such as documentation, references and catalogs. An owner can accept the failure for a page that must stay whole, such as a legal text.
needs: content
---

# HTML pages hold a readable amount of text

## Fix

1. Find where the text comes from. Look first for repeated parts: a full navigation tree, a mega menu, a second copy of the menu for small screens, tab panels that hold the same text for each variant, or data written into the page as visible text.
1. Cut the repeats in the layout or template. One menu that styles adapt to each screen is enough.
1. If the content itself is long, split the page by topic. Give each part its own address, title and heading, and link the parts from a short overview page.
1. For long lists, paginate with real `<a href>` links, so that a client without JavaScript reaches each page. A button that loads more does not do this.
1. Keep old links working. Redirect the old address if the page goes away, or keep it as the overview.
1. Change the template, the content source or the generator config, not the built files. In a CMS, look for the setting for items per page.

## Check it worked

This prints the number of characters of text in a page:

```sh
curl -sSfL https://example.com/docs/long-page | python3 -c 'import re,sys; t=re.sub(r"(?is)<(script|style|noscript|template|svg|head)\b.*?</\1\s*>|<!--.*?-->|<[^>]+>"," ",sys.stdin.read()); print(len(" ".join(t.split())))'
```

Each page you changed prints 50000 or less. More than 100000 fails the rule.

## What we did here

Nothing to do: each page of the site holds under 5,000 characters of text.
