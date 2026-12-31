---
rule: docs-pages-structured
description: Use when documentation pages have little server-rendered text, no headings or code blocks without a language.
applies: Developer documentation. Other pages are not judged.
needs: content
---

# Documentation pages are structured text

## Fix

1. Request a documentation page without a browser and read its HTML.
1. If the text is missing, turn on static generation or server rendering in the documentation tool or framework, so that the server sends it.
1. Give the page headings: one `<h1>`, then `<h2>` and `<h3>` for its sections, in the source text.
1. Name the language of each code block. In markdown, write it after the opening fence, such as `python` or `sh`. In HTML, use a class with the `language-` prefix:

   ```html
   <pre><code class="language-python">print("hello")</code></pre>
   ```

1. Choose the language of the code itself, and `text` for plain output.
1. Check that the highlighter or converter keeps that class in the built page. Change its config if it drops it.

## Check it worked

This prints the headings and code tags of a page:

```sh
curl -sSfL https://example.com/docs/install | tr '\r\n\t' '   ' | grep -oiE '<(h[1-6]|pre|code)( [^>]*)?>'
```

It lists headings, and each code block names a language on its `pre` or `code` tag, or on an element around it: if a `pre` shows none, look at the element around it. Search the HTML for a sentence that the page shows.

## What we did here

Not done here: the site has no developer documentation pages. The steps above are not tested here.
