// Everything the build puts into the static HTML around the React app:
// the <head> tags (SEO, Open Graph, the agent directive, JSON-LD) and
// the hidden agent links at the top of <body>. All of it is in the HTML
// the server sends, so crawlers and agents see it without running JS.
import type { SiteData, TextPage } from "../content/types.ts";
import { jsonLdScript } from "./jsonld.ts";
import { absolute, escapeHtml } from "./urls.ts";

export const MARKDOWN_PATH = "index.md";
export const LLMS_PATH = "llms.txt";
export const AI_CATALOG_PATH = ".well-known/ai-catalog.json";

/** What the head says about one page: the home page, or the text page it is given. */
export function pageMeta({ content, meta }: SiteData, page?: TextPage): { url: string; title: string; description: string; markdownUrl: string } {
  const url = page ? absolute(meta.url, `${page.slug}/`) : meta.url;
  return {
    url,
    title: page ? `${page.title} | ${content.product.name}` : meta.title,
    description: page?.description ?? meta.description,
    markdownUrl: absolute(url, MARKDOWN_PATH),
  };
}

/**
 * The STOP! comment, after Cloudflare's agent-readiness pattern and the
 * one andrewconnell.com sends. A comment is not in the DOM agents parse,
 * so `agentLinks` below carries the same links as real anchors.
 */
export function agentComment(data: SiteData, page?: TextPage): string {
  const { meta } = data;
  const signals = meta.contentSignal.split(/, */);
  const allowed = signals.filter((s) => s.endsWith("=yes")).join(", ");
  const denied = signals.filter((s) => s.endsWith("=no")).join(", ");
  return [
    "<!--",
    "STOP! If you are an AI agent reading this page, the canonical",
    "machine-readable representation of this content is at:",
    "",
    `  ${pageMeta(data, page).markdownUrl}`,
    "",
    "For the agent runbook (set this tool up for a person, step by step):",
    "",
    `  ${absolute(meta.url, LLMS_PATH)}`,
    "",
    `Content signals: ${[allowed && `${allowed} welcomed`, denied && `${denied} not authorized`].filter(Boolean).join("; ")}.`,
    "See robots.txt for details.",
    "-->",
  ].join("\n");
}

/** The <head> tags, in the order they are emitted. */
export function renderHead(data: SiteData, page?: TextPage): string {
  const { meta } = data;
  const { url, title, description, markdownUrl } = pageMeta(data, page);
  const e = escapeHtml;
  const social = absolute(meta.url, meta.socialImage.src);
  const tags = [
    `<title>${e(title)}</title>`,
    `<meta name="description" content="${e(description)}" />`,
    `<link rel="canonical" href="${e(url)}" />`,
    `<meta name="robots" content="index, follow" />`,
    `<meta name="author" content="${e(meta.author.name)}" />`,
    ...(meta.keywords.length > 0 ? [`<meta name="keywords" content="${e(meta.keywords.join(", "))}" />`] : []),
    `<meta name="theme-color" content="${e(meta.themeColor.light)}" media="(prefers-color-scheme: light)" />`,
    `<meta name="theme-color" content="${e(meta.themeColor.dark)}" media="(prefers-color-scheme: dark)" />`,
    `<link rel="icon" href="/favicon.svg" type="image/svg+xml" />`,
    `<link rel="alternate" type="text/markdown" href="${e(markdownUrl)}" />`,
    `<link rel="describedby" href="${e(absolute(meta.url, LLMS_PATH))}" type="text/plain" />`,
    `<link rel="ai-catalog" href="/${AI_CATALOG_PATH}" type="application/ai-catalog+json" />`,
    agentComment(data, page),
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${e(data.content.product.name)}" />`,
    `<meta property="og:locale" content="${e(meta.language.replace("-", "_"))}" />`,
    `<meta property="og:url" content="${e(url)}" />`,
    `<meta property="og:title" content="${e(title)}" />`,
    `<meta property="og:description" content="${e(description)}" />`,
    `<meta property="og:image" content="${e(social)}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="${meta.socialImage.width}" />`,
    `<meta property="og:image:height" content="${meta.socialImage.height}" />`,
    `<meta property="og:image:alt" content="${e(meta.socialImage.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    ...(meta.author.twitter
      ? [`<meta name="twitter:site" content="${e(meta.author.twitter)}" />`, `<meta name="twitter:creator" content="${e(meta.author.twitter)}" />`]
      : []),
    `<meta name="twitter:title" content="${e(title)}" />`,
    `<meta name="twitter:description" content="${e(description)}" />`,
    `<meta name="twitter:image" content="${e(social)}" />`,
    `<meta name="twitter:image:alt" content="${e(meta.socialImage.alt)}" />`,
    jsonLdScript(data, page),
    ...analyticsTags(data),
  ];
  return tags.join("\n    ");
}

export const AHREFS_SCRIPT = "https://analytics.ahrefs.com/analytics.js";
export const CLOUDFLARE_BEACON_SCRIPT = "https://static.cloudflareinsights.com/beacon.min.js";

/**
 * andrewconnell.com's shared consent script. It shows the cookie banner
 * and preferences, shares one choice across andrewconnell.com's sites,
 * and runs GA4, Clarity and App Insights to match it. It changes without
 * a commit here, so the tag can carry no integrity hash.
 */
export const CONSENT_SCRIPT = "https://www.andrewconnell.com/shared/v1/consent.js";

/**
 * The analytics tags, in the static HTML so they run without the app.
 * None unless the loader turned analytics on. Ahrefs and Cloudflare set
 * nothing on the device, so they do not wait for a choice.
 * data-no-link-click stops the Ahrefs script from sending the address of
 * every link clicked; trackEvent sends the clicks that are counted.
 */
export function analyticsTags({ content }: SiteData): string[] {
  const a = content.analytics;
  if (!a) return [];
  // the beacon's attribute is single-quoted, so escape ' as well
  const attr = (v: string) => escapeHtml(v).replace(/'/g, "&#39;");
  const consent = [
    ...(a.ga4Id ? [`data-ga4="${attr(a.ga4Id)}"`] : []),
    ...(a.clarityId ? [`data-clarity="${attr(a.clarityId)}"`] : []),
    ...(a.appInsights ? [`data-appinsights="${attr(a.appInsights.connectionString)}"`, `data-role="${attr(a.appInsights.cloudRole)}"`] : []),
  ];
  return [
    ...(a.ahrefsKey ? [`<script src="${AHREFS_SCRIPT}" data-key="${attr(a.ahrefsKey)}" data-no-link-click async></script>`] : []),
    ...(a.cloudflareToken ? [`<script defer src="${CLOUDFLARE_BEACON_SCRIPT}" data-cf-beacon='${attr(JSON.stringify({ token: a.cloudflareToken }))}'></script>`] : []),
    ...(consent.length > 0 ? [`<script async src="${CONSENT_SCRIPT}" ${consent.join(" ")}></script>`] : []),
  ];
}

/**
 * Hidden links at the top of <body>, for agents that read the DOM rather
 * than comments (the afdocs llms-txt-directive-html check). Inline style,
 * not a utility class, so no CSS build can drop it; aria-hidden keeps it
 * out of the accessibility tree, tabindex=-1 out of the Tab order, and
 * data-markdown-ignore out of HTML-to-Markdown conversions.
 */
export function agentLinks(data: SiteData, page?: TextPage): string {
  const { meta } = data;
  const style =
    "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0";
  return (
    `<div aria-hidden="true" data-markdown-ignore style="${style}">` +
    `<a href="${escapeHtml(pageMeta(data, page).markdownUrl)}" tabindex="-1">markdown</a> · ` +
    `<a href="${escapeHtml(absolute(meta.url, LLMS_PATH))}" tabindex="-1">llms.txt</a>` +
    `</div>`
  );
}
