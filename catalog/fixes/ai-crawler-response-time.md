---
rule: ai-crawler-response-time
description: Use when the server takes longer than about 1.8 seconds to begin its answer to an AI crawler.
applies: Public sites with pages that crawlers may read. The time depends on where it is measured, so an owner whose logs show quick answers can accept the warning.
needs: server
---

# The server answers AI crawlers quickly

## Fix

1. Measure first, with the command below: several pages, a few times each, and also from a machine in another place. One slow try can be the network or a server that was asleep.
1. Repeat it with the name of a browser after `-A`. The comparison shows where to look.
   - **Only the crawler waits:** something treats it apart. Look at bot protection that holds requests, a cache that skips bots or keeps one copy for each `User-Agent`, and a plugin or middleware that tests that header.
   - **Both wait:** the page is slow for people too. Go on with the next steps.
   - **Only the first try is slow:** the page was not in a cache, or the server had stopped. Crawlers ask for many rarely read pages, so they meet this more often than people.
1. Find what takes the time, in the logs or a profiler of the server: a slow query, a call to another service, a plugin, or a page that is built anew for each request.
1. Remove that cause, or do the work earlier:
   - **Site generator or framework:** build pages that are the same for everyone at deploy time.
   - **Own server or CMS:** switch on its page cache, and add the missing index to a slow query.
   - **CDN:** let it keep the HTML of public pages for a short time, and refresh it in the background.
1. Never cache a page that depends on who asks, such as an account, a cart or a page behind a sign-in: a shared cache would show it to others. Leave out each response that sets a cookie.
1. On a static host such as GitHub Pages there is no server to tune. If it stays slow, put a CDN in front or move: that is a choice of the owner.
1. If crawlers themselves overload the server, tell the owner. A limit that answers 429 with `Retry-After` is a policy, not a fix for a slow page.

## Check it worked

```sh
for i in 1 2 3; do
  curl -sS -o /dev/null -w '%{http_code} %{time_pretransfer} %{time_starttransfer}\n' -A GPTBot https://example.com/ |
    awk '{printf "%s %.2f s\n", $1, $3 - $2}'
done
```

Each line has the status and the wait from sending the request until the answer begins. The status is 200: for a redirect, ask for the final address, and a refusal is no page to time. The quickest of the three is at most 1.8 seconds, above which the time counts as poor. A good one is 0.8 or less. Try a page that is seldom read, not only the home page.

## What we did here

Nothing to do: the site is on GitHub Pages. Three requests with the name `GPTBot` each began to answer within 0.2 seconds.
