---
rule: form-labels
description: Use when a form field has no label that is tied to it in the markup.
applies: Sites with forms.
needs: content
---

# Form fields have labels

## Fix

1. Find each field without a label, and the component or form builder that writes it.
1. Add a visible `<label>` whose `for` is the `id` of the field:

   ```html
   <label for="signup-email">Email address</label>
   <input id="signup-email" name="email" type="email">
   ```

1. Keep each `id` unique on the page. A form component used twice needs a generated `id`.
1. A placeholder is not a label: it goes away when a person types.
1. For a group of radio buttons or checkboxes, wrap them in a `<fieldset>` with a `<legend>`, and label each one.
1. Where the design shows no label, such as a search box, hide the label visually with CSS, not with `display: none`. `aria-label` also works.
1. In a form builder or plugin, turn labels on in its settings. For an embedded third-party form, tell the owner.

## Check it worked

Run these in the browser console of each page with a form. The first lists fields without a label, the second lists repeated ids:

```js
[...document.querySelectorAll('input, select, textarea')].filter(f => !['hidden', 'submit', 'button', 'reset', 'image'].includes(f.type) &&
  f.checkVisibility() && ![...f.labels].some(l => l.textContent.trim()) && !f.getAttribute('aria-label')?.trim() && !f.title.trim() &&
  !(f.getAttribute('aria-labelledby') || '').split(/\s+/).some(i => document.getElementById(i)?.textContent.trim()))
```

```js
[...document.querySelectorAll('[id]')].map(e => e.id).filter((id, i, all) => all.indexOf(id) !== i)
```

The first returns an empty array, and the second lists no id of a field. Click a label: its field takes focus.

## What we did here

Nothing to do: the site has no forms.
