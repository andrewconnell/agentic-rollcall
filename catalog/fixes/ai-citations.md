---
rule: ai-citations
description: Use when AI assistants answer questions about the subject of a site and do not name its pages as a source.
applies: Sites that want assistants to name them. No owner controls what an assistant cites, so the rule can stay open after every step.
needs: content
---

# AI answers cite the pages

## Fix

Nothing makes an assistant cite a page. These steps remove what stands in the way and make the page worth citing.

1. Ask the owner for the questions, in the words of a customer or a reader, that the site should be a source for. Keep only those that a page of the site really answers, or that the owner can answer.
1. Find out whether assistants can read those pages. `robots.txt` allows the search crawlers the owner wants, no firewall refuses them, and the text is in the HTML without JavaScript. A site that shuts out `OAI-SearchBot`, for example, is not shown in the search answers of ChatGPT. Whether to let such a crawler in is the choice of the owner.
1. Give each question one page. Say the answer in plain words near the top, under a heading that names the subject, and the details below it.
1. Add what only this site knows: its own measurements, prices, examples, limits and experience. Name the author, the date and the sources, all of them real.
1. Use one name for the company and for each product on every page, and link the page from others on the site.
1. Correct what is out of date or contradicts another page.

Do not write text that only machines can see, address instructions to an assistant, invent figures, quotes or reviews, or publish many thin pages for variations of one question.

## Check it worked

First see that a page can be fetched. This prints 200:

```sh
curl -sSL -o /dev/null -w '%{http_code}\n' -A OAI-SearchBot https://example.com/guide
```

A site that admits only verified bots can refuse this test and still let the real crawler in: look in its logs.

Then ask by hand. Put each question to the assistants that matter to the owner, with web search on and in a new conversation, and write down the date and the sources that the answer names. Answers differ from one try to the next, so ask several times on different days, and compare with a list from before the change. An audit service of your choice can collect the same over time. Allow for weeks, not hours.

## What we did here

Not done here: nobody has collected the answers of assistants about this project. The steps above are not tested here.
