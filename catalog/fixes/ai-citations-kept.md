---
rule: ai-citations-kept
description: Use when AI assistants that used to name a page as a source name it less often or no longer.
applies: Sites that keep a record of the answers in which assistants cite them. Without earlier answers there is nothing to compare.
needs: content
---

# Pages stay a source for AI answers

## Fix

1. Confirm that the drop is real. Compare the same questions, assistants and country over several days. Answers vary, and an assistant can change how it searches without any change of the site.
1. Write down which pages lost citations, and from which day. One page points to its content or its address, all pages at once to access or to the assistant.
1. Look at what changed on the site shortly before, in the history of the repository, the deployments and the settings of the CDN:
   - The page moved or was removed. Redirect the old address to the page that now has its content, not to the home page.
   - `robots.txt`, a `noindex` or a new bot protection keeps the crawlers out. Undo what was not meant. If the owner meant it, the loss is its price: stop here.
   - A redesign left the text to JavaScript, or behind a sign-in or a tab. Put public text back in the HTML.
   - The passage that was cited was shortened or removed. Put it back if it is still true.
1. If nothing changed, read the page as a visitor. Correct what is out of date, and change its modification date only with its text.
1. Open the sources that the answers name now. If they answer better, find out what this page lacks and what the owner can truly add. Do not copy them.
1. If the subject has passed, or the page serves its readers as it is, leave it. Tell the owner.

## Check it worked

The first command prints the status, the number of redirects and the final address of a page that lost citations. The other two print what can keep it out of search:

```sh
page=https://example.com/guide
curl -sSL -o /dev/null -w '%{http_code} %{num_redirects} %{url_effective}\n' -A OAI-SearchBot "$page"
curl -sSfL -o /dev/null -D - "$page" | grep -i '^x-robots-tag'
curl -sSfL "$page" | tr '\r\n' '  ' | grep -ioE '<meta[^>]*(robots|googlebot|bingbot)[^>]*>'
```

The first line starts with 200 and ends with the page that has the content. No line holds `noindex`, `none` or `nosnippet`, unless the owner wants that. No output of the last two also passes, if `curl` printed no error.

Then put the recorded questions to the same assistants again, on several days, and note the sources with the date. An audit service of your choice that stores answers can do this. A recovery can take weeks and is not certain, so keep the record.

## What we did here

Not done here: there is no record of earlier answers to compare with. The steps above are not tested here.
