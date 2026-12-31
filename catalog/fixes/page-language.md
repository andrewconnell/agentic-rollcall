---
rule: page-language
description: Use when the html element has no lang attribute or one that is not a language code.
applies: Every site with web pages.
needs: content
---

# The page language is declared

## Fix

1. Find where the `<html>` element is written: a root layout, a theme template, a generator config or a CMS language setting.
1. Set `lang` to the language the text of the page is written in, as a BCP 47 code such as `en`, `de`, `pt-BR` or `zh-Hant`.

   ```html
   <html lang="en">
   ```

1. On a site with several languages, take the value from each page's locale. Do not put one constant in the shared layout.
1. Mark a passage in another language with `lang` on its own element.
1. If you cannot tell which language a page is in, ask the owner.
1. In a framework, set it in the root layout or document file, so that the server output has it, not only a script.

## Check it worked

```sh
curl -sSfL https://example.com/ | tr '\r\n\t' '   ' | grep -oiE '<html[^>]*>'
```

It prints a `lang` with the code of the page's language. Run it for one page of each language.

## What we did here

Nothing to do: each page declares `en-US`.
