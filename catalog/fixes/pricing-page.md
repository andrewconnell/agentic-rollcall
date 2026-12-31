---
rule: pricing-page
description: Use when a site sells something and has no page that states its prices as text, or its pricing link is broken.
applies: Sites that sell a product, a service or a subscription. A site that sells nothing can exclude the rule. A shop whose prices are on its product pages can accept it.
needs: content
---

# Pricing has its own page

## Fix

1. Ask the owner for the current prices, the currency, the billing period, what each plan includes, and whether tax is included. Take nothing from an old page, a competitor or a guess.
1. Look at what the site has. A pricing link that answers 404 needs its page back, or the right address. A price section on the home page can stay, but the prices also need a page of their own.
1. Publish the page at a plain address, such as `/pricing`, and link it from the main menu with the word that visitors expect, such as `Pricing`.
1. Write each amount as text with its currency beside it, such as `$49 per month` or `49 EUR per month`. An amount in an image, or one that only a script writes, does not reach a reader that sees neither. Render the page on the server or in the build.
1. If a switch changes between monthly and yearly prices, put both in the HTML and label each.
1. State limits, extra fees and the date until which an offer holds, where they apply.
1. If prices are on request, say so on the page, say what the price depends on, and say how to ask and who answers. Give a starting price only if the owner confirms it. A page without an amount still gets a warning, and the owner can accept it. Never invent a number to remove it.
1. Keep prices in one source that the page, the checkout and any structured data read, so that they cannot differ.
1. For a shop with many products, a page on price ranges or shipping costs helps only when it says something true and new. Otherwise the owner accepts the rule.

## Check it worked

```sh
curl -sSfL https://example.com/pricing | python3 -c '
import html,re,sys
t=re.sub(r"(?is)<(script|style|template|noscript)\b.*?</\1\s*>|<!--.*?-->|<[^>]+>"," ",sys.stdin.read())
t=" ".join(html.unescape(t).split())
c=r"(?:[$€£¥₹]|\b(?:USD|EUR|GBP|CHF|CAD|AUD|JPY|INR)\b)"
print("\n".join(m.group() for m in re.finditer(c+r" ?\d[\d.,]*|\d[\d.,]* ?"+c,t)) or "no amount with a currency")'
```

It prints each amount that is in the text of the page. For another currency, add its sign. The owner compares the amounts with what the checkout charges. Then open the home page and follow the link to the pricing page.

## What we did here

Not done here: the project is free and open source, and sells nothing. The steps above are not tested here.
