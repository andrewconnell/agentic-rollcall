---
rule: link-text
description: Use when links have no text, or only words such as "click here" or "read more".
applies: Every site with web pages.
needs: content
---

# Link text says where the link goes

## Fix

1. List the links with no text or with vague text, and find the template or component that writes each.
1. Rewrite the visible text so that it names the destination, such as "Read the installation guide" in place of "Read more". In a card list, make the title the link.
1. An icon link or image link needs a name too: the `alt` of the image, or text that is hidden visually.

   ```html
   <a href="/feed.xml"><img src="/rss.svg" alt="RSS feed"></a>
   ```

1. Use `aria-label` only where the design has no room. It replaces the visible words, so start it with them: `aria-label="Read more about pricing"`.
1. A link with `href="#"` or `javascript:` that runs a script is a button: make it a `<button>`. Remove a link only when it does nothing. Do not hide a link with `aria-hidden` to pass.
1. Fix shared components once, such as "Read more" in a theme. Take the name from the page it links.

## Check it worked

Run this in the browser console of a page:

```js
const name = e => (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => document.getElementById(i)?.textContent || '').join(' ').trim()
  || e.getAttribute('aria-label')?.trim() || (e.matches('img, input[type="image"]') && e.alt)
  || [...e.childNodes].map(n => n.nodeType === 3 ? n.data : n.nodeType === 1 && !n.matches('[hidden], [aria-hidden="true"], script, style, noscript') ? name(n) : '').join(' ').replace(/\s+/g, ' ').trim() || e.title || '';
[...document.querySelectorAll('a[href]')].filter(a => !a.closest('[hidden], [aria-hidden="true"]')).map(a => [name(a), a.href])
  .filter(([n]) => !n || /^(click here|here|read more|more|link)$/i.test(n))
```

It returns an empty array.

## What we did here

Nothing to do: each link of the site has text that says where it goes.
