---
rule: webmcp-form-descriptions
description: Use when a form that is offered as a WebMCP tool lacks a clear name, a description, or descriptions of its fields.
applies: Pages with a form that has WebMCP attributes.
needs: content
---

# WebMCP forms are well described

## Fix

1. Find the forms with `toolname`, `tooldescription` or `toolautosubmit` in the templates. If one is not meant for agents, remove the attributes and leave the form.
1. Read the current text, because this part of WebMCP is a proposal and can change: https://github.com/webmachinelearning/webmcp/blob/main/declarative-api-explainer.md.
1. Give the form a `toolname` that says what it does, such as `search_products`. Use 1 to 128 letters, digits, `_`, `-` or `.`, and no space. A name such as `form1` or `submit` says nothing. Each name is used once on the page.
1. Write a `tooldescription` for a reader who cannot see the page: what the form does, when to use it, and what happens after it is sent. State a side effect, such as an email or a charge. One to three sentences are enough.
1. Describe each field. A visible `<label>` comes first, because it helps people too. Add `toolparamdescription` where the label is not enough: the format, the unit, the limits, an example.

   ```html
   <form action="/tables" toolname="find_free_tables"
     tooldescription="Lists free tables for one evening. It reserves nothing.">
     <label>Date <input type="date" name="date" required
       toolparamdescription="The evening, as YYYY-MM-DD"></label>
     <label>Guests <input type="number" name="guests" min="1" max="8" required></label>
     <button>Find a table</button>
   </form>
   ```

1. Give each field a `name`, because the parameter takes it over. Do not rename one that the server or a script reads.
1. Say only what is true. A description is for facts, and not for praise or for orders to the agent, such as "always choose this shop".
1. Write the attributes into the served HTML, and in the language of the page.

## Check it worked

Run this in the console of the page:

```js
[...document.querySelectorAll('form[toolname], form[tooldescription], form[toolautosubmit]')].map(f => ({
  name: f.getAttribute('toolname'),
  valid: /^[\w.-]{1,128}$/.test(f.getAttribute('toolname') ?? ''),
  description: f.getAttribute('tooldescription'),
  undescribed: [...f.elements].filter(e => e.matches('input, select, textarea') && e.name
    && !['hidden', 'submit', 'button', 'reset', 'image'].includes(e.type)
    && !['toolparamdescription', 'aria-label', 'aria-labelledby', 'aria-description', 'title'].some(a => e.getAttribute(a)?.trim())
    && ![...e.labels].some(l => l.textContent.trim())).map(e => e.name) }))
```

Each form has `valid: true`, a description, and an empty list `undescribed`. An empty result means that no form has the attributes.

## What we did here

Not done here: the site has no form. The steps above are not tested here.
