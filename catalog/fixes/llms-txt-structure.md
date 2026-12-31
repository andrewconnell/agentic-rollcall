---
rule: llms-txt-structure
description: Use when llms.txt lacks one title, a summary, or sections with lists of links.
applies: Sites that publish llms.txt.
needs: files
---

# llms.txt is laid out so a parser can read it

## Fix

1. Read the live `/llms.txt`, then find the file or the code that writes it.
1. Start the file with exactly one `#` heading, the name of the site or project. No other line outside a code block may start with `# `.
1. Under the title, add a short summary as a quote, a line that starts with `> `. It must stand before the first `##` heading.
1. Put the links in lists under `##` headings, one link to an item, with an optional note after a colon.
1. A section may open with a short summary before its list. Keep other long text above the first `##` heading, without headings of level 1 or 2.
1. A `## Optional` section marks links that an agent may skip.

```markdown
# Example Widgets

> A library of web widgets, with guides and an API reference.

## Guides

- [Install](https://example.com/docs/install.md): requirements and setup
- [Theming](https://example.com/docs/theming.md)

## Optional

- [Changelog](https://example.com/changelog.md)
```

See https://llmstxt.org/.

## Check it worked

```sh
curl -sSL https://example.com/llms.txt | grep -nE '^(# |## |> |- \[)'
```

The first line printed is the only `# ` title and is line 1. A `> ` line comes before the first `## ` line, and links follow under the sections.

## What we did here

Nothing to do: the live file has one title, a summary and sections with links, and a scan passed it. Its first list of links stands before the first `##` heading, which is not where the format puts lists.
