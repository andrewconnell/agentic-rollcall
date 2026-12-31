---
rule: form-autocomplete
description: Use when fields for a person's own details have no autocomplete attribute.
applies: Sites with forms that ask for names, addresses, payment or sign-in details.
needs: content
---

# Form fields declare their purpose

## Fix

1. List the fields that ask about the user. Leave out fields about other people or things, such as a search box or a gift message.
1. Add the `autocomplete` token of the HTML standard that fits:
   - **Name:** `name`, or `given-name` and `family-name`; `organization`.
   - **Contact:** `email`, `tel`.
   - **Address:** `address-line1` and `address-line2` for one-line fields, `street-address` only for a `<textarea>`, `address-level2` (city), `address-level1` (state or region), `postal-code`, `country` (code) or `country-name`.
   - **Payment:** `cc-name`, `cc-number`, `cc-exp`, `cc-csc`.
   - **Sign-in:** `username`, `current-password`, `new-password`, `one-time-code`.

   ```html
   <input id="city" name="city" autocomplete="address-level2">
   ```

1. Where a form has two addresses, prefix `shipping` or `billing`, as in `shipping postal-code`.
1. Set it in the form component or the form builder. Do not set `off` on these fields.

## Check it worked

Run this in the browser console of each page with a form:

```js
[...document.querySelectorAll('input:not([type="hidden"], [type="submit"], [type="button"], [type="image"], [type="reset"]), select, textarea')]
  .map(f => `${f.name || f.id}: ${f.getAttribute('autocomplete') ?? '(none)'}`)
```

Each field about the user has the token that fits. Payment fields in a provider's frame are not listed.

## What we did here

Nothing to do: the site has no forms.
