---
rule: webmcp-safe-submit
description: Use when a form that pays, deletes or takes a password is set to submit by itself after an agent fills it.
applies: Pages with a form that has the WebMCP attribute toolautosubmit.
needs: content
---

# Sensitive WebMCP forms wait for the user

## Fix

`toolautosubmit` lets an agent send a form without a look by the person. Without it, the agent fills the form, and the person checks it and presses the button.

1. Search the templates, components and scripts for `toolautosubmit`. A script can add it as well.
1. For each form, find out what happens on the server when it is sent. Do not go by its name alone.
1. Remove the attribute from each form that does one of these:
   - pays, buys, orders, transfers or withdraws
   - deletes, removes or cancels
   - takes a password, a payment card or another secret
   - sends a message, publishes something, or changes an account or its rights
1. Keep it only on a form that reads, such as a search or a filter. When you are not sure, remove it. The form still works for people and for agents.
1. For a form with a password or a card, ask the owner whether agents should fill it at all. If not, also remove `toolname` and `tooldescription`. Leave the form itself, its fields and its `autocomplete` values as they are.
1. Do not give the tool or the button a softer name to pass the check. If the name hides what the form does, make it say so: `delete_account`, not `update_profile`.
1. Look at tools that a script registers for the same actions. The check does not see them, but they need the confirmation of the person inside the page as well.
1. Keep every confirmation, sign-in and check on the server. This attribute adds no protection, and removing it replaces none.

WebMCP is still a proposal. Read what the attribute does now at https://github.com/webmachinelearning/webmcp/blob/main/declarative-api-explainer.md.

## Check it worked

Run this in the console of each page that has such forms. It sends nothing:

```js
[...document.querySelectorAll('form[toolautosubmit]')].map(f => ({
  tool: f.getAttribute('toolname'),
  address: f.getAttribute('action'),
  buttons: [...f.elements].filter(e => e.type === 'submit').map(e => e.textContent.trim() || e.value),
  secret: [...f.elements].some(e => e.type === 'password' || /(^|\s)cc-/i.test(e.getAttribute('autocomplete') ?? '')) }))
```

An empty list means that no form submits by itself. Each form that is left has `secret: false`, and its name, address and buttons show that it only reads. The owner then fills and sends the changed forms by hand on a test copy of the site, never on the live one: they work as before.

## What we did here

Not done here: the site has no form. The steps above are not tested here.
