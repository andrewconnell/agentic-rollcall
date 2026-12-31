---
rule: aria-hidden-use
description: Use when aria-hidden="true" is on the body or around links, buttons or fields that take focus.
applies: Every site with web pages.
needs: content
---

# aria-hidden does not hide live controls

## Fix

1. Find each element with `aria-hidden="true"` that is or holds a control, and find what sets it: the template, a component or a script.
1. If the content should be available, remove the attribute.
1. If it should be out of use, take it out of reach too: `hidden` or `display: none` when it is not shown, `inert` when it stays visible but must not be used.

   ```html
   <div class="drawer" inert><a href="/help">Help</a></div>
   ```

   Remove `inert` or `hidden` when the part opens.
1. A dialog library often sets `aria-hidden` on the body or on siblings of an open dialog. Never on the `body`: it hides the dialog too. Use `<dialog>` with `showModal()`, or update the library.
1. Icons and other decoration with no control can keep the attribute.

## Check it worked

Run this in the browser console, with menus and dialogs both closed and open:

```js
[...document.querySelectorAll('html[aria-hidden="true"], body[aria-hidden="true"]'),
  ...[...document.querySelectorAll('[aria-hidden="true"], [aria-hidden="true"] *')]
    .filter(e => (e.tabIndex >= 0 || e.isContentEditable) && !e.matches('a:not([href], [tabindex]), :disabled') && !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true }))]
```

It returns an empty array. Then press Tab through the page.

## What we did here

Nothing to do: the hidden parts of the site hold no control in the Tab order.
