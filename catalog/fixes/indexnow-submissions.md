---
rule: indexnow-submissions
description: Use when pages are added, changed or removed and the site does not tell the search engines that take part in IndexNow.
applies: Sites whose pages change often. A small site that seldom changes can rely on its sitemap, and its owner can accept this.
needs: server
---

# Page changes are announced through IndexNow

## Fix

1. Ask the owner whether the site may send its addresses to these search engines. One message reaches all that take part, because they pass it on to each other. The protocol speaks for those engines only, so keep the sitemap for the rest.
1. Look for support that is already there. Many content systems and SEO plugins and some CDNs can send the messages: switch that on, and skip the other steps.
1. Otherwise make a key with at least 8 and at most 128 characters: letters, digits and hyphens. Publish it as a UTF-8 text file in the root folder of the host, named after the key, with only the key in it: `/<key>.txt`. The key is no password for the site, but keep it out of public posts, because whoever has it can send addresses in its name.
1. After a deployment is live, or when the content system publishes, send the addresses that were added, changed or removed since the last time:

   ```http
   POST /indexnow HTTP/1.1
   Host: api.indexnow.org
   Content-Type: application/json; charset=utf-8

   {"host": "example.com", "key": "<key>", "urlList": ["https://example.com/guide"]}
   ```

1. One message holds at most 10,000 addresses, all of the host that has the key file. Send from the production site only, never an address of a preview, an account or an unpublished page.
1. Compare the content to find what changed. Do not send every page after each build, or a page whose text is the same: the engines can answer 429 to a sender that asks too much.
1. Write each answer to the log of the job. A failed message must not stop a deployment.

## Check it worked

For a key of your own, put it in the first line. A web page in place of the file does not pass:

```sh
key=your-key
test "$(curl -sSfL "https://example.com/$key.txt")" = "$key" && echo 'key file is right' || echo 'key file is wrong'
```

After the next real change of a page, look at the log of the job, or of the plugin. Do not change a page or send a message only to test this. It names that page and no unchanged one, with this answer:

- 200: received. 202: received, and the key is still to be checked.
- 403: the key file was not found or has another key. 422: an address is not of this host. 429: too many messages.

A 200 does not promise that the page is listed. The webmaster tools of an engine, or an audit service of your choice, can show what arrived.

## What we did here

Not done here: the site has a few pages that seldom change, and its sitemap names them. The steps above are not tested here.
