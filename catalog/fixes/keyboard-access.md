---
rule: keyboard-access
description: Use when a control cannot be reached or used with the keyboard, or focus moves in a strange order.
applies: Sites with links, buttons, menus, forms or other controls.
needs: content
---

# Controls work from the keyboard

## Fix

1. Walk through the page with the Tab key and note each control that you cannot reach or use.
1. Replace a clickable `<div>` or `<span>` with a `<button type="button">` for an action, or an `<a href>` for a page. They take focus and the keyboard with no script.

   ```html
   <button type="button" class="card-toggle">Show details</button>
   ```

1. If an element cannot be replaced, it needs `tabindex="0"`, a role and key handlers: Enter and Space for a button, Enter for a link.
1. Remove `tabindex` values above 0, and fix the order in the source. Check CSS that moves elements.
1. Keep the focus outline visible. Do not remove it without a replacement, such as a `:focus-visible` style.
1. Menus and dialogs: Escape closes them, and focus returns to the control that opened them.
1. Fix the component or theme, not one page. Tell the owner about third-party widgets you cannot change.

## Check it worked

Do this on a test copy of the site, never on the live site, because a button can send or change something. Press Tab from the top of the page, without the mouse. Focus reaches each control in reading order, is always visible, and leaves each part again. In a tab list, radio group or menu, Tab reaches one item and the arrow keys the others. An open modal dialog keeps the focus until it closes. Enter and Space work the buttons, Enter follows links.

This lists elements with a `tabindex` above 0:

```js
[...document.querySelectorAll('[tabindex]')].filter(e => e.tabIndex > 0)
```

It returns an empty array.

## What we did here

Nothing to do: a Tab walk of the home page reached its links and buttons, with no `tabindex` above 0.
