---
title: Privacy
description: What this site records about a visit, and what the Rollcall action and CLI send to others when you run a scan.
type: WebPage
---

This page covers two things: this site, and the tool. The site is one of Andrew Connell's project sites, and the [privacy policy](https://www.andrewconnell.com/pages/privacy-policy/) for those sites covers it. This page adds what is particular to Rollcall.

## When you visit this site

{{privacyNote}}

The site has no accounts and no forms. Any cookies it sets are for analytics, or remember your cookie choice for all of Andrew's project sites; the privacy policy lists them. If you pick a light or dark theme, your browser remembers the pick in its local storage. The site is hosted on GitHub Pages, and GitHub [logs the IP addresses of visitors](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) for security.

## When you run a scan

The action runs in your own GitHub Actions job, and the CLI runs on your own machine. Neither sends anything to this project or its maintainer. With the default settings, a scan does send your URLs to two services that other people run:

- `isitagentready.com` receives each URL that you list.
- `isagentready.com` receives the first URL. It keeps public rankings, so your site may be listed there.

The third scanner, `afdocs`, runs where the scan runs and sends no URL to a scanning service. Neither does Rollcall's own scanner, which requests your site, and addresses that the site names, itself. To keep a scan local, set `scanners` to `rollcall` or `afdocs`. The [README]({{repo}}#where-your-urls-are-sent) has the details. Do not scan an address that carries a secret, such as a token in its query string.
