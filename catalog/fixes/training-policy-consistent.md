---
rule: training-policy-consistent
description: Use when robots.txt closes the site to some training crawlers and leaves it open to others.
applies: Public sites. An owner who treats these crawlers differently on purpose can accept the warning.
needs: decision
---

# robots.txt treats training crawlers alike

## Fix

1. Show the owner which names are closed and which are open, and ask whether that is meant. A list that was right when it was written misses the names that came later. If the difference is meant, change nothing and accept the warning.
1. If it is not, ask for one answer: may AI models learn from this content? Do not choose for the owner. Say what else some names control:
   - `GPTBot`, `ClaudeBot` and `CCBot` are crawlers that collect content that models can be trained on.
   - `Amazonbot` and `meta-externalagent` also collect for other uses in the products of their operators.
   - `Bytespider` is the crawler of ByteDance's Toutiao Search. Its operator's page (in Chinese) does not mention model training: https://zhanzhang.toutiao.com/docs/intro/26899. The scan compares it, so the owner decides by their own logs. Closing it can take the site out of that search.
   - `Google-Extended` and `Applebot-Extended` are not crawlers. They are names in `robots.txt` that say how content already crawled may be used. `Google-Extended` also covers grounding in Google AI products outside Search. Neither takes a site out of search results.
1. Find where `/robots.txt` comes from: a file, a generator, a CMS setting, or a CDN that adds lines.
1. Give each name the same answer.
   - **None may:** put every name in one group with `Disallow: /`, as below.
   - **All may:** remove the `Disallow: /` from their groups. A name that keeps a group ignores the `*` group, so repeat in it each `Disallow` line that must still hold, such as one for `/account/`.
1. Do not write `Disallow: /` under `User-agent: *` for this: it takes the site out of ordinary search engines too.
1. If the site states the same wish elsewhere, such as in a `Content-Signal` line or in its terms, make the two agree.

```text
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: CCBot
User-agent: Amazonbot
User-agent: Bytespider
User-agent: meta-externalagent
User-agent: Google-Extended
User-agent: Applebot-Extended
Disallow: /
```

New names appear, so review the list now and then.

## Check it worked

This prints the answer for the root of the site:

```sh
curl -sSfL https://example.com/robots.txt | python3 -c '
import sys
text=sys.stdin.read().lstrip("\ufeff \r\n")
if not text or text[0]=="<": sys.exit("no robots.txt was read")
rules={}; names=[]; last=""
for line in text.splitlines():
  k,_,v=line.split("#")[0].partition(":"); k=k.strip().lower(); v=v.strip()
  if k=="user-agent":
    if last!=k: names=[]
    names.append(v.lower()); rules.setdefault(v.lower(),{})
  elif k in ("allow","disallow"):
    for n in names: rules[n][k]=rules[n].get(k) or v in ("/","*","/*")
  else: continue
  last=k
for b in sys.argv[1:]:
  r=rules.get(b.lower(),rules.get("*",{}))
  print("closed" if r.get("disallow") and not r.get("allow") else "open  ",b)
' GPTBot ClaudeBot CCBot Amazonbot Bytespider meta-externalagent Google-Extended Applebot-Extended
```

Each line has the same word, and it is the answer of the owner.

## What we did here

Nothing to do: the live `robots.txt` has one group, for every crawler, so each name gets the same answer.
