---
rule: faq-structured-data
description: Use when a page shows questions and answers but has no FAQPage markup.
applies: Pages with a visible list of frequently asked questions. Do not add one to a site for this rule.
needs: content
---

# Visible FAQs have FAQPage markup

## Fix

1. Find the pages that show a list of questions with answers. If the list is not a FAQ, such as headings in an article that happen to be questions, change nothing and tell the owner.
1. Find where the questions come from: a content file, a CMS block or a component. Write the page and the markup from that one source, so that they cannot differ.
1. Add one `FAQPage` to the page, with a `Question` for each pair, in the words the page shows:

   ```html
   <script type="application/ld+json">
   {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
     {"@type": "Question", "name": "Can I return a widget?",
      "acceptedAnswer": {"@type": "Answer", "text": "Yes, within 30 days."}}
   ]}
   </script>
   ```

1. Serialize it as JSON and escape `<` as `\u003c`.
1. Mark up only what a visitor can read, including answers behind an accordion. Do not add questions for search engines.
1. Many FAQ blocks and SEO plugins have a setting that writes this markup.

## Check it worked

This prints the questions in the markup:

```sh
curl -sSfL https://example.com/faq | python3 -c 'import json,re,sys; w=lambda n: [n]*("Question" in str(n.get("@type")))+[q for v in n.values() for q in w(v)] if isinstance(n,dict) else [q for v in n for q in w(v)] if isinstance(n,list) else []; [print(q.get("name")) for b in re.findall(r"(?is)<script[^>]*application/ld\+json[^>]*>(.*?)</script>",sys.stdin.read()) for q in w(json.loads(b))]'
```

Compare them with the page: the same questions, in the same words. Then check the markup with https://validator.schema.org/.

## What we did here

Not done here: the site shows no list of questions and answers. The steps above are not tested here.
