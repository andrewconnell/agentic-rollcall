---
rule: llms-txt-size
description: Use when llms.txt is longer than 50,000 characters, so that an agent may cut it off.
applies: Sites with a large llms.txt, usually large documentation sites.
needs: files
---

# llms.txt is short enough to read whole

## Fix

1. Measure the file. Up to 50,000 characters pass, and more than 100,000 fail.
1. Split it into files by section, such as `/docs/llms-guides.txt` and `/docs/llms-api.txt`. Name each one `llms.txt` or `llms-<name>.txt`, so that it is recognized as a part of the index.
1. Keep in `/llms.txt` the title, the summary and one link to each section file, with a note on what it holds.

```markdown
# Example Widgets

> Documentation for Example Widgets.

## Sections

- [Guides](https://example.com/docs/llms-guides.txt): install, configure, deploy
- [API reference](https://example.com/docs/llms-api.txt): every method
```

1. Do not drop pages only to make the file shorter. Do shorten long notes and take out page text that was pasted in.
1. Change the generator, not its output, so that the split stays.
1. Keep each section file under 50,000 characters too.

## Check it worked

```sh
curl -sSfL -w '%{stderr}%{content_type}\n' https://example.com/llms.txt | LC_ALL=C.UTF-8 wc -m
```

It prints the type of the file, and 50000 or less. `curl` prints no error, and the type is not `text/html`, which means a web page in place of the file. Each section file that it links answers 200 and is as small.

## What we did here

Nothing to do: the live file is about 6,000 characters.
