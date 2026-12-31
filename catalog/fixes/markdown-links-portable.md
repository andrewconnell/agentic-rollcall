---
rule: markdown-links-portable
description: Use when links in a markdown page are relative, start at the site root or are broken.
applies: Documentation sites that serve markdown versions of pages.
needs: files
---

# Links in markdown are absolute

## Fix

1. Find the code that writes the markdown versions.
1. When it writes a file, resolve each address against the public address of the page: links, images, reference definitions, `href` and `src` in inline HTML, and anchors such as `#setup`. Anchors alone are not judged, and the command does not show them.
   - `../api/` becomes `https://example.com/docs/api/`.
   - `/logo.png` becomes `https://example.com/logo.png`.
1. Use the URL resolution of the language, such as `new URL(address, pageUrl)`, not string joins. Leave code blocks as they are.
1. Take the site's address from the build configuration, so that previews and production each get the right one.
1. Where a link leads to a page that has a markdown version, link that version, and check that it exists.
1. Repair broken links or take them out. A `.md` link must give markdown, not a web page.

Links that depend on the folder of the page fail when there are two or more and they are at least a tenth of all links. Links that start at `/` give a warning.

## Check it worked

```sh
curl -sSfL -w '%{stderr}%{content_type}\n' https://example.com/docs/setup.md | grep -oE '\]\([^)]+\)' | grep -vE '\]\((https?://|mailto:|#)'
```

It prints the type of the file, and no link outside code examples. `curl` prints no error, and the type is not `text/html`, which means a web page in place of the file. Open a few of the full links: each answers 200.

## What we did here

Nothing to do: every link a scan judged on the home page's markdown had a full address, and the five it tested worked.
