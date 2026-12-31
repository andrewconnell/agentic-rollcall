---
rule: sitemap
description: Use when a scan finds no XML sitemap, or one that is not well-formed or lists no address.
applies: Every site.
needs: files
---

# An XML sitemap is published

## Fix

1. Find out what is there. Look at `/robots.txt` for a line that starts with `Sitemap:`, and at `/sitemap.xml`. Many frameworks, site generators and content systems can write a sitemap: look for a setting or an official plugin first.
1. Generate the file in the build, or by the system that has the pages, so that it changes with them. A file written by hand goes stale.
1. List only public pages that answer 200 at their final address. Leave out redirects, errors, pages with `noindex`, and account, cart or search pages. Never list a private or unpublished address: the file is public.
1. Write each address in full, with the scheme and host that visitors use. Save the file as UTF-8, and escape `&` as `&amp;`. Add `lastmod` only when you know the real date of the last change.

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
     <url><loc>https://example.com/</loc></url>
     <url><loc>https://example.com/about</loc></url>
   </urlset>
   ```

1. One file holds at most 50,000 addresses and 50 MB. Above that, write several files and a `<sitemapindex>` that lists them.
1. Serve it at `/sitemap.xml`, and add its full address on a line of its own in `robots.txt`: `Sitemap: https://example.com/sitemap.xml`. Leave the other lines of that file as they are. Correct or remove a `Sitemap:` line that leads nowhere. Name the plain XML file and not a `.gz` copy, which some readers do not unpack.
1. If a single-page app answers `/sitemap.xml` with its home page, a rewrite catches it. Put the file in the folder that the host serves as it is.

## Check it worked

```sh
curl -sSfL https://example.com/robots.txt | grep -i '^sitemap:'
curl -sSfL https://example.com/sitemap.xml | python3 -c '
import sys, xml.etree.ElementTree as E
r=E.fromstring(sys.stdin.buffer.read())
ns,_,name=r.tag.rpartition("}")
if name not in ("urlset","sitemapindex"): sys.exit("not a sitemap: "+name)
u=[e.text.strip() for e in r.iter(ns+"}loc") if e.text]
if not u: sys.exit("lists no address")
print("\n".join(u[:20]))' | while IFS= read -r a; do
  curl -gsS -o /dev/null -w '%{http_code} %{url_effective}\n' "$a"; done
```

The first command prints the address of the sitemap. Use that address in the second one. It asks for the first 20 addresses in the file, and each line starts with 200. In an index these are the sitemaps: repeat the command for each. An XML error means that the file is broken or is a web page.

## What we did here

Nothing to do: the build writes `sitemap.xml` from the pages of the site, and `robots.txt` names it. The live file answers 200 and lists full addresses.
