---
rule: markdown-complete
description: Use when a markdown response holds only a part of the page and does not clearly link the rest.
applies: Documentation sites that serve markdown versions of pages.
needs: server
---

# Markdown arrives in one piece

## Fix

1. Read a reported markdown file to its end. Look for a cut, a line such as `Page 1 of 5`, or a link to a next part.
1. Find what splits it: a pagination setting, a size limit in a route or a CDN function, or content that the browser loads later.
1. Best, send the whole page in one response. Raise or remove the limit for the markdown route.
1. If it must be split, link the next part in the text:
   - use a full address, near the top, within the first 5,000 characters or the first tenth;
   - call it what it is, such as `Next part`;
   - make each part answer 200 with markdown, never 404 or an empty body.

```markdown
# API reference (part 1)

[Next part](https://example.com/api.md?page=2)
```

1. If the count is only about a list, such as search results, and nothing is cut, word it so that it does not read as a part of a document.

A `Link` header with `rel="next"` alone gives only a warning.

## Check it worked

```sh
curl -sSfL -w '%{stderr}%{content_type}\n' https://example.com/api.md | tail -n 20
curl -sSfL https://example.com/api.md | grep -iE 'page [0-9]+ of|showing|next part'
```

`curl` prints no error. The first shows the real end of the page and the type of the file, which is not `text/html`. If the second finds a next part, its full address answers 200 with the rest.

## What we did here

Nothing to do: a scan of the home page found no sign that a part of its markdown is missing.
