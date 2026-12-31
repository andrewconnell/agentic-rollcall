---
rule: developer-docs-linked
description: Use when a site has developer documentation and no visible link on its home page leads there.
applies: Sites that have documentation for developers. A site without any has nothing to link, and can accept or exclude the rule.
needs: content
---

# The home page links to developer documentation

## Fix

1. Find the documentation. Look for a `docs.` or `developer.` host, a `/docs` or `/developers` path, and a folder in the repository that a documentation generator builds. If there is none, stop. Do not write a placeholder page to have something to link. If the scan took another page for documentation, tell the owner, who can exclude the rule.
1. If the documentation is not public, or is out of date, ask the owner before you link it.
1. Look at the links that the home page has now. A link that is there but gives a 404 or 410 needs the right address, not a second link.
1. Add one ordinary link to the main menu or the footer of the shared layout, so that every page has it:

   ```html
   <a href="/docs">Documentation</a>
   ```

1. Use a short, plain name, such as `Docs`, `Documentation`, `Developers` or `API reference`, in the language of the page. A name such as `Learn` or `Resources` does not tell a reader what is behind it.
1. Link to the start page of the documentation, at an address on your own domain that answers without a sign-in. Avoid a chain of redirects.
1. Make it visible. A link that `hidden`, `aria-hidden="true"` or a style takes away does not count. An entry in a menu that opens on a click is fine when it is in the HTML that the server sends.
1. If a script builds the menu, render it on the server or in the build, so that a reader that runs no script sees the link too.

## Check it worked

```sh
curl -sSfL https://example.com/ | tr '\n\t' '  ' | grep -oiE '<a [^>]*href=[^>]*>' | grep -iE 'docs|documentation|developer|reference|/api'
curl -sSL -o /dev/null -w '%{http_code} %{url_effective}\n' https://example.com/docs
```

The first command lists links in the served home page, and yours is one of them. If your address has none of these words, search for the address. In the second command, use the address from the link: it prints 200 and an address on your own domain. Then open the home page and find the link with your eyes, on a narrow screen too.

## What we did here

Not done here: this project's site is one page with a few text pages, and has no developer documentation of its own. It links to the README on GitHub. The steps above are not tested here.
