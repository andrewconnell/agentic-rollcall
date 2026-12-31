---
rule: pages-open-to-ai-search
description: Use when robots.txt lets search engines fetch a page and keeps the crawlers of AI search or assistants from it.
applies: Public sites that want AI search and assistants to read their pages. An owner who keeps some pages from them can accept the failure.
needs: decision
---

# robots.txt opens each public page to AI search

## Fix

1. Ask the owner whether AI search and assistants may read the listed pages. Closing them is a valid policy: if it is meant, change nothing and accept the rule. The names are `OAI-SearchBot`, `Claude-SearchBot` and `PerplexityBot` for search, and `ChatGPT-User`, `Claude-User` and `Perplexity-User` for a page that a person asks about. `ChatGPT-User` and `Perplexity-User` may fetch a page whatever the file says.
1. Find where `/robots.txt` comes from: a file, a generator, a CMS setting, or a CDN that adds lines.
1. Find the line that closes the page. A crawler obeys the groups that name it, and the `*` group only when none does. In its rules the longest matching path wins, and `Allow` wins a tie.
1. Change that line only:
   - In a group that names these agents, remove the `Disallow` line, or shorten what it covers.
   - If it must stay for other pages, add a longer `Allow` line for the public ones.
   - Under `*`, a change opens the page to every crawler without a group of its own. If the owner wants only these agents in, give them a group, and repeat in it each `Disallow` line that must still hold.
1. Leave the lines for accounts, carts and private areas, and any block of training crawlers such as `GPTBot`, `ClaudeBot` and `CCBot`. This rule does not ask about those.

```text
User-agent: OAI-SearchBot
User-agent: Claude-SearchBot
User-agent: PerplexityBot
Allow: /guides/public/
Disallow: /guides/
Disallow: /account/
```

Here the three may read all but `/account/` and the guides that are not public. Use the paths of the site.

## Check it worked

Put the path of a listed page in the first line:

```sh
curl -sSfL https://example.com/robots.txt | python3 -c '
import re,sys
path,*bots=sys.argv[1:]; text=sys.stdin.read().lstrip("\ufeff \r\n")
if not text or text[0]=="<": sys.exit("no robots.txt was read")
rules={}; names=[]; last=""
for line in text.splitlines():
  k,_,v=line.split("#")[0].partition(":"); k=k.strip().lower(); v=v.strip()
  if k=="user-agent":
    if last!=k: names=[]
    names.append(v.lower()); rules.setdefault(v.lower(),[])
  elif k in ("allow","disallow"):
    for n in names: rules[n]+=[(len(v),k=="allow",v)] if v else []
  else: continue
  last=k
for b in bots:
  hit=[(0,True)]
  for n,a,v in rules.get(b.lower(),rules.get("*",[])):
    p=re.escape(v).replace(r"\*",".*")
    if re.match(p[:-2]+"$" if v[-1]=="$" else p,path): hit.append((n,a))
  print("open  " if max(hit)[1] else "closed",b)
' /guides/public/a-page Googlebot OAI-SearchBot Claude-SearchBot PerplexityBot ChatGPT-User Claude-User Perplexity-User
```

It prints `open` for each agent that the owner lets in. Try a private path too: it is still `closed`.

## What we did here

Nothing to do: the live `robots.txt` has one group, for every crawler, with `Allow: /`.
