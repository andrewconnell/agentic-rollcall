---
rule: markdown-code-fences
description: Use when a code block in a markdown page is opened and never closed.
applies: Documentation sites that serve markdown versions of pages.
needs: content
---

# Code fences in markdown are closed

## Fix

1. Open the reported file at the line named. A fence is a line of three or more backticks or tildes.
1. Close it with the same character, at least as many of them as opened it, and nothing after. Indent it like the opening line, above all inside a list item.
1. A block that shows a fence needs a longer outer fence: if the content has a run of three backticks, open and close the block with four.
1. Fix the source page. If the source is right, fix the converter: it must choose an outer fence longer than any run inside the block, and write the closing line even after truncating.
1. Add a build check that reads each markdown file and fails on an open fence.

See https://spec.commonmark.org/.

## Check it worked

```sh
curl -sSfL -w '%{stderr}%{content_type}\n' https://example.com/docs/setup.md | awk '{
  sub(/\r$/, "")
  s = $0; sub(/^ */, "", s)
  if (!match(s, /^(```+|~~~+)/)) next
  f = substr(s, 1, RLENGTH); rest = substr(s, RLENGTH + 1)
  if (open == "") { if (f ~ /^~/ || rest !~ /`/) { open = f; line = NR } }
  else if (index(f, open) == 1 && rest ~ /^[ \t]*$/) open = ""
} END { print (open == "" ? "closed" : "open fence at line " line) }'
```

It prints the type of the file and `closed`. `curl` prints no error, and the type is not `text/html`, which means a web page in place of the file. The command does not read fences inside quotes.

## What we did here

Nothing to do: a scan found no open fence in the markdown of the home page.
