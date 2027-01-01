---
rule: nlweb-ask
description: Use when a site has no /ask address that answers plain-language questions in the NLWeb format.
applies: Sites with a lot of content whose owner wants to run a question service. Any other site can accept or exclude the rule.
needs: decision
---

# An NLWeb ask endpoint is offered

## Fix

Ask the owner first. NLWeb is a service that runs all the time, needs a search index, and calls a language model many times for each question, which usually costs money. Most sites do not need it, and an ordinary search page or `llms.txt` can be enough. If the owner does not want it, change nothing and accept or exclude the rule.

1. Ask for the monthly budget, the model provider, and which content may be used. A static host cannot run it: it needs a server or a function beside the site.
1. Read the current documentation at https://github.com/nlweb-ai/NLWeb. The project still changes, so take names and settings from there.
1. Index public pages only. Leave out drafts, account pages, customer data and paid content. Update the index when a page changes, and remove what was unpublished.
1. The owner creates the accounts for the model and the index, and puts their keys in the host's secret store. No key goes in the repository, in the page or in an answer.
1. Before it is public, limit it: requests for each client, the length of a question, and a hard spending limit at the provider. Answer 429 with `Retry-After` above the limit.
1. Serve `/ask`. It takes the question in `query`. With `streaming=false` it answers one JSON object with a `query_id` and a list `results`, where each entry has `url`, `name`, `site`, `score`, `description` and `schema_object`. The mode `list` returns matching pages, and with `generate` the model writes an answer, which costs more and can be wrong.
1. The reference server gives the same service to MCP clients at `/mcp`. Offer the tool `ask` there, and announce it only when it works.
1. Give the service no tool and no right to change anything. A question from a stranger is untrusted text.

## Check it worked

This asks one question. The reference server can make dozens of calls to the model for it, more than 50 by its own documentation. Ask the owner first, and run it once:

```sh
curl -sSfL -G https://example.com/ask --data-urlencode 'query=What is this site about?' -d mode=list -d streaming=false | jq '{query_id, results: (.results | length), first: .results[0].url}'
```

It prints an id, a number above 0, and the address of a public page of your site. A parse error means that the address answers with a web page. The owner also looks at the first bill.

## What we did here

Accepted. The site is static files on GitHub Pages, which cannot answer a question, and its few pages are short. We listed the rule in our accept file with that reason ([#76](https://github.com/andrewconnell/agentic-rollcall/issues/76)). The steps above are not tested here.
