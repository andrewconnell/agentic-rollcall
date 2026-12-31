---
rule: llms-txt-links-resolve
description: Use when a link in llms.txt answers 404 or 410.
applies: Sites that publish llms.txt.
needs: files
---

# Links in llms.txt work

## Fix

1. Test every link in the live file and list those that fail. Ten percent or more broken links on the site fail the rule, and even one gives a warning.
1. For each broken link, decide which is wrong:
   - The page moved: use its new address.
   - The page is gone: remove the line.
   - The page should exist, such as a markdown version that the build does not write: fix the build.
1. If the file is written by hand and pages change, generate it from the same source as the sitemap, so that a removed page leaves both.
1. Add a build or CI step that checks each address on the site against the built files and fails on a miss.
1. Use full addresses. Check the letter case and the final slash, which many hosts treat as different paths.

## Check it worked

```sh
curl -sSfL https://example.com/llms.txt | grep -oE '\]\(https?://[^) ]+' | cut -c3- |
  while read -r url; do
    code=$(curl -sSL -o /dev/null -w '%{http_code}' "$url"); echo "$code $url"
  done
```

There is a line for each full address in the file. Every line starts with 200. `000` means no answer. The command reads only full addresses, so open any relative link by hand.

## What we did here

Nothing to do: each link in the live file answered 200.
