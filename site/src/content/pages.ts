import type { SiteContent, TextPage } from "./types";

/** The text page at a path such as /about/, or undefined for the home page and any other path. */
export function findPage(content: SiteContent, pathname: string): TextPage | undefined {
  const slug = pathname.replace(/index\.html$/, "").replace(/^\/|\/$/g, "");
  return content.pages?.find((page) => page.slug === slug);
}

/**
 * A content href that works from every page of the site: a site path such
 * as `llms.txt` or `about/` is taken from the root. URLs and #fragments
 * stay as they are.
 */
export function siteHref(href: string): string {
  return /^(?:[a-z][a-z0-9+.-]*:|[#/])/i.test(href) ? href : `/${href}`;
}
