---
rule: server-rendered-content
description: Use when the HTML of a page holds little or no text until JavaScript runs.
applies: Sites with content that agents would read. An owner can accept the failure for a page that is only an application behind a sign-in.
needs: server
---

# Content does not depend on scripts

## Fix

1. Request the page without a browser and read the HTML. An empty root element and a "Loading" message mean that scripts build the text in the browser.
1. Find how the site renders, and turn on static generation or server rendering for the public pages.
   - **Next.js:** fetch the data in server components, not in browser effects. `output: 'export'` writes static files; set it only when no route needs a server at request time.
   - **Nuxt:** keep server rendering on, or run `nuxt generate`.
   - **SvelteKit:** remove `ssr = false`, and set `export const prerender = true` for pages that can be built ahead.
   - **Angular:** add server rendering with `ng add @angular/ssr`.
   - **Astro:** a `client:only` component has no server HTML. Use another `client:` directive if it can render on the server.
   - **A single-page app with no such framework:** prerender the public routes in the build.
1. Put the main text in the server output. Content that a browser script fetches from an API must be fetched at build or request time.
1. Send all clients the same page. Do not build a second version for bots, which can drift from what people see.
1. If the site is not built here, such as a hosted page builder, tell the owner which setting or plan decides this.

## Check it worked

This prints the number of characters of text in the HTML:

```sh
curl -sSfL https://example.com/ | python3 -c 'import re,sys; t=re.sub(r"(?is)<(script|style|noscript|template|svg|head)\b.*?</\1\s*>|<!--.*?-->|<[^>]+>"," ",sys.stdin.read()); print(len(" ".join(t.split())))'
```

A page with scripts needs at least 200, and the number should be close to the text you see in a browser. Then search the HTML for a sentence from the middle of the page.

## What we did here

Nothing to do: the build prerenders each page. A request with `curl` got the text without JavaScript.
