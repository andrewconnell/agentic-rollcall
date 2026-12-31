---
rule: widget-state
description: Use when a menu, tab, switch or similar widget does not say whether it is open, selected or on.
applies: Sites with interactive widgets.
needs: content
---

# Interactive widgets expose their state

## Fix

1. List the widgets that open, select or toggle, and the component behind each.
1. Use a native element where one fits: `<details>` with `<summary>` for a disclosure, a checkbox or radio button for a choice, `<select>` for a list. They report their state.
1. For other widgets, set the attribute on the control:
   - **Menu button or disclosure:** `aria-expanded`.
   - **Tab:** `aria-selected`, with the roles `tablist`, `tab` and `tabpanel`.
   - **Toggle button:** `aria-pressed`, with a label that stays the same.
   - **Switch:** `role="switch"` with `aria-checked`; on a checkbox, `checked` is enough.
1. Change the value in the same code that changes what people see, and set the right one in the server output.

   ```html
   <button type="button" aria-expanded="false" aria-controls="menu">Menu</button>
   ```

1. A role promises keyboard behavior too: follow https://www.w3.org/WAI/ARIA/apg/ for the pattern, or use a maintained component library.

## Check it worked

Do this on a test copy of the site, never on the live site, because a widget can save what you set. Run this in the browser console, work each widget with the keyboard, and run it again:

```js
[...document.querySelectorAll('[aria-expanded], [aria-selected], [aria-pressed], [aria-checked], summary, input[type="checkbox"], input[type="radio"]')]
  .map(e => (e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.textContent).trim().slice(0, 30) + ' ' + (e.matches('summary') ? 'open=' + e.parentElement.open
    : 'checked' in e ? 'checked=' + e.checked : ['aria-expanded', 'aria-selected', 'aria-pressed', 'aria-checked'].filter(a => e.hasAttribute(a)).map(a => a + '=' + e.getAttribute(a)).join(' ')))
```

Each widget from your list is there, and its value matches what you see both times. One that is missing states nothing.

## What we did here

Nothing to do: the tabs of the site update `aria-selected` when another tab is chosen.
