---
rule: llms-txt-pointer-markdown
description: Use when a scan finds that the markdown versions of some pages do not mention the llms.txt file of the site.
applies: Sites that have an llms.txt file and serve markdown versions of their pages.
needs: files
---

# Markdown pages point to llms.txt

## Fix

1. Check that `/llms.txt` answers 200. If the site has none, write that file first.
1. Find the code or template that writes the markdown versions. Fix it there, and not in the files it writes, so that new pages get the line too.
1. Under the title and summary, add one line with a link to the full address of the file. The scanner looks for `/llms.txt` with the slash, so its bare name in the text does not count.
1. Add a test that every markdown version has the link. This is easy to miss when a site gets a second kind of page.

```markdown
# Page title

> What the page is about.

[Index for agents](https://example.com/llms.txt)
```

## Check it worked

```sh
curl -sSfL https://example.com/about/index.md | sed -n 1,10p | grep '/llms.txt'
```

Try one address for each kind of page. The command prints the line with the link.

## What we did here

The home page had the link. The three newer text pages came through another function and did not, and the next scan warned about them. That function now writes the line, and a test checks each page. Work: [#32](https://github.com/andrewconnell/agentic-rollcall/issues/32).
