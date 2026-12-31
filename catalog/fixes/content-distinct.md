---
rule: content-distinct
description: Use when two or more pages of a site hold nearly the same text, or a page repeats text that is on many other sites.
applies: Sites with articles or products. Text that must repeat, such as legal terms or a quoted standard, can stay, and the owner can accept it.
needs: content
---

# Each page says something of its own

## Fix

1. Group the pages that are alike, and leave out of the comparison what every page shares, such as menus and footers. Find the reason for each group before you write anything.
1. **One page at several addresses,** such as with and without a parameter: keep one address. Redirect the others to it, or, where they must work, give them a `<link rel="canonical">` with its full address.
1. **Two pages for one purpose:** ask the owner which one stays. Move what only the other has into it, and redirect the other address.
1. **Variants of one product,** such as sizes: one page with a choice is often enough. Keep separate pages when people look for each one, and state on each what really differs.
1. **Pages for places or audiences with one text and another name in it:** keep those about which the owner has something true to say, such as an address, opening hours or work done there. Merge the rest.
1. **Text from a supplier or a partner:** keep the exact specifications, and add what the owner knows from selling or using the thing.
1. **Text that AI helped to write:** a person who knows the subject reads it, removes what is general or wrong, and adds what is their own. If nothing is left to add, the page is not needed.

Do not reword a text only to make it look different, and do not invent a difference, a test or an experience. Removing or merging pages is a decision of the owner: show the list first.

## Check it worked

This compares two pages and prints how much of the shorter one, in runs of five words, is in the other too. It leaves out scripts, menus, headers and footers. It needs `bash`:

```bash
python3 -c '
import html,re,sys
def runs(f):
  t=open(f,encoding="utf-8",errors="replace").read()
  t=re.sub(r"(?is)<!--.*?-->|<(script|style|nav|header|footer|template|noscript)\b.*?</\1\s*>"," ",t)
  w=re.findall(r"\w+",html.unescape(re.sub(r"(?s)<[^>]*>"," ",t)).lower())
  return {tuple(w[i:i+5]) for i in range(len(w)-4)}
a,b=map(runs,sys.argv[1:])
if not a or not b: sys.exit("a page has no text to compare")
print(f"{100*len(a&b)/min(len(a),len(b)):.0f}% shared")
' <(curl -sSfL https://example.com/first) <(curl -sSfL https://example.com/second)
```

No number is the limit. It is clearly lower than before, and a reader can say in one sentence what each page has that the other lacks. A merged page answers at one address, and the old address leads to it. An audit service of your choice can compare all the pages of a site.

## What we did here

Nothing to do: the site has four pages, each with its own subject. The command above found that no two of them share more than 4% of the shorter one.
