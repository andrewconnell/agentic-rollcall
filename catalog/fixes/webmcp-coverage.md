---
rule: webmcp-coverage
description: Use when a page offers some WebMCP tools, but an important form on it is not one of them.
applies: Pages that use WebMCP already. A page without WebMCP is a matter for the rule on WebMCP tools.
needs: decision
---

# WebMCP covers the main forms

## Fix

Ask the owner which forms an agent may use. WebMCP is a draft that still changes, and "not this form" is a good answer: then leave the form alone and accept the rule.

1. List the forms on the page, and what each is for. Search, filters, booking and contact are usual candidates. A newsletter box or a cookie banner is seldom important.
1. Leave out forms that take a password or a payment card, and forms for administrators, unless the owner asks for them.
1. Read the current text before you write code: https://webmachinelearning.github.io/webmcp/ for tools in a script, and https://github.com/webmachinelearning/webmcp/blob/main/declarative-api-explainer.md for forms. Use the names that the browsers of your visitors support. At the end of 2026 the draft uses `window.toolManager`, while Chromium 159 still has `document.modelContext`, behind a flag.
1. For a plain form, add attributes to the form that exists:

   ```html
   <form action="/search" toolname="search_products"
     tooldescription="Finds products by name. Use it to look for something to buy.">
     <label>Words <input name="q" required toolparamdescription="Name of a product, or a part of it"></label>
     <button>Search</button>
   </form>
   ```

1. For a form that a script handles, register one tool that calls the same function as the button. Do not write a second way to the server. The tool runs with the same validation, the same sign-in and the same rights as the form, and the server checks them again.
1. Give each tool its own name. Do not offer one action twice, once by attributes and once by a script.
1. Do not add `toolautosubmit` to a form that changes, sends, buys or deletes something. Without it, the person looks at the form and presses the button.
1. Test for the feature in the browser first, so that the page works as before without it.

## Check it worked

Run this in the console of the page. In Chromium 159, first turn on the flag "Experimental Web Platform features":

```js
console.table([...document.querySelectorAll('form')].filter(f => f.checkVisibility()).map(f => ({
  form: f.getAttribute('aria-label') || f.getAttribute('id') || f.getAttribute('action') || f.textContent.trim().slice(0, 40),
  toolname: f.getAttribute('toolname') ?? '' })));
console.log(document.modelContext ? (await document.modelContext.getTools()).map(t => t.name) : 'no WebMCP in this browser');
```

The table lists the visible forms. Each one that the owner chose has a `toolname`, or a tool from a script in the list below the table. When a form has a `toolname` and the list lacks it, its name is invalid or it has no description. Then, on a test copy of the site, never on the live site, use by hand each form that changes nothing, such as a search: it works as before. Leave the test of the other forms to the owner, on the test copy too.

## What we did here

Not done here: the page has no form and offers no WebMCP tools. Whether it should is an open decision ([#34](https://github.com/andrewconnell/agentic-rollcall/issues/34)). The steps above are not tested here.
