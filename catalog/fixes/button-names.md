---
rule: button-names
description: Use when a button has no text or label, such as a button that holds only an icon.
applies: Sites with buttons.
needs: content
---

# Buttons have a name

## Fix

1. Find each button without a name, and the component that writes it. Fix the component, such as a shared icon button that takes no label.
1. Read what the button does in its code, and name the action, such as "Close" or "Search". Do not name the icon.
1. Give the name as text that is hidden visually, or as `aria-label`, and hide the icon:

   ```html
   <button type="button" aria-label="Search">
     <svg aria-hidden="true" focusable="false">...</svg>
   </button>
   ```

1. Visible text is better where the design has room. If there is visible text, do not replace it with a different `aria-label`.
1. An `input` of type `button` needs a `value`, and of type `image` needs an `alt`.
1. Make the label a required property of the component, and translate it with the rest of the page.

## Check it worked

Run this in the browser console, also with menus and dialogs open:

```js
const name = e => (e.getAttribute('aria-labelledby') || '').split(/\s+/).map(i => document.getElementById(i)?.textContent || '').join(' ').trim()
  || e.getAttribute('aria-label')?.trim() || (e.matches('img, input[type="image"]') && e.alt)
  || [...e.childNodes].map(n => n.nodeType === 3 ? n.data : n.nodeType === 1 && !n.matches('[hidden], [aria-hidden="true"], script, style, noscript') ? name(n) : '').join(' ').replace(/\s+/g, ' ').trim() || e.title || '';
[...document.querySelectorAll('button, [role="button"], input[type="button"], input[type="image"]')]
  .filter(b => b.checkVisibility() && !name(b) && !(b.type === 'button' && b.tagName === 'INPUT' && b.value.trim()))
```

It returns an empty array.

## What we did here

Nothing to do: each button of the site has text or an `aria-label`.
