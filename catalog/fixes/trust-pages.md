---
rule: trust-pages
description: Use when a scan finds no about, contact or privacy page on a site, or finds one with little text.
applies: Every public site.
needs: content
---

# The site says who is behind it

## Fix

1. Look for the pages under other names first, such as `/team/` or `/legal/privacy/`. If they exist, link them from the footer under plain names, or redirect `/about/`, `/contact/` and `/privacy/` to them.
1. Collect the facts from the owner: who runs the site, how to reach them, and what the site records about a visitor. Read the code for the last one: analytics, forms, cookies, local storage, and the host's own logs. Do not invent any of it.
1. Write the pages that are missing, with some paragraphs of real text each:
   - **About:** what the site is, who is behind it, and what it is not, where people could be confused.
   - **Contact:** the right place for each kind of request. Ask before you publish an email address, a phone number or a postal address. An issue tracker or a form is enough for many projects.
   - **Privacy:** what is recorded, by whom and why. If the owner has a policy that covers this site, summarize what is particular here and link to it, so that there are not two policies to maintain.
1. Give every page a footer link to each of the three, and add them to the sitemap.
1. Add JSON-LD of type `AboutPage` and `ContactPage` to the first two.
1. Have the owner read the pages before they go live. They speak for the owner, and a wrong privacy page is worse than none.

## Check it worked

```sh
for page in about contact privacy; do curl -sSL -o /dev/null -w "%{http_code} %{url_effective}\n" "https://example.com/$page/"; done
curl -sSfL https://example.com/ | grep -oiE 'href=[^ >]*(about|contact|privacy)[^ >]*' | sort -u
```

Use the real paths if the pages have other names. The first command prints 200 and the address of each page. An address of another page, such as the home page, means that the page does not exist. Open each one too, because some sites answer 200 for any path. The second command prints a link to each of the three pages.

## What we did here

Added `/about/`, `/contact/` and `/privacy/`, built from markdown files, with footer links, markdown versions, sitemap entries and JSON-LD. The privacy page shows the same sentence about analytics as the footer, from one source, and links to the policy that covers all the project sites of the author. The contact page gives no email or postal address: it points to GitHub issues, the security policy and the author's own site. Work: [#32](https://github.com/andrewconnell/agentic-rollcall/issues/32).
