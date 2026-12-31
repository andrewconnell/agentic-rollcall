---
rule: llms-txt-pointer-html
description: Use when HTML pages do not mention llms.txt, or mention it only late or out of sight.
applies: Documentation sites that serve llms.txt at /llms.txt.
needs: content
---

# HTML pages point to llms.txt

## Fix

1. Check that `/llms.txt` answers 200. If there is none, write it first.
1. Find the layout or template that every page uses, such as the root layout of a framework, the theme of a documentation tool or a shared header. Change it there, not page by page.
1. Add one line with a link to `/llms.txt`, as the first thing in the body:

```html
<body>
  <p><a href="/llms.txt">Index of this site for AI agents: llms.txt</a></p>
```

1. The line must be in the HTML that the server sends, not added by a script.
1. It must survive conversion to text. Do not use the `hidden` attribute, `aria-hidden`, a comment, `<template>` or `<noscript>`. A meta element or a `Link` header alone is not enough. A link that CSS hides from view but leaves to screen readers is fine.
1. The bare name `llms.txt` with no path or link gives only a warning.

## Check it worked

```sh
curl -sSL https://example.com/docs/ | grep -o -m1 'href="[^"]*llms\.txt"'
```

It prints the link. In the page source, it stands near the start of the body, within the first tenth of the text. Try one page of each template.

## What we did here

Nothing to do: the live home page has a link to `llms.txt` at the top of its body.
