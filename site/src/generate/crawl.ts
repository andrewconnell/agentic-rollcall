// robots.txt and sitemap.xml. The sitemap has the home page and the text
// pages; every policy in robots.txt comes from the Content-Signal in
// site.yml (`contentSignal`), so flipping a signal is a one-line content
// change.
import type { SiteData } from "../content/types.ts";
import { absolute, escapeHtml } from "./urls.ts";

// Names that steer model training. Crawlers that fetch for a search or for
// a user have other names and stay out of this list. The last one is the
// token that training crawlers share
// (draft-kelley-aipref-training-preference-signal).
const TRAINING_AGENTS = [
  "GPTBot",
  "ClaudeBot",
  "CCBot",
  "Google-Extended",
  "Applebot-Extended",
  "Amazonbot",
  "Bytespider",
  "meta-externalagent",
  "__usage_ai-training",
];

// The name that Content-Usage (draft-ietf-aipref-attach) has for each
// Content-Signal.
const USAGE_NAMES: Record<string, string> = { search: "search", "ai-input": "ai-use", "ai-train": "train-ai" };

/** The Content-Signal line, and the Content-Usage line that says the same. */
function preferences(contentSignal: string): string[] {
  const usage = contentSignal.split(/, */).flatMap((signal) => {
    const [name = "", answer] = signal.split("=");
    return USAGE_NAMES[name] ? [`${USAGE_NAMES[name]}=${answer === "yes" ? "y" : "n"}`] : [];
  });
  return [`Content-Signal: ${contentSignal}`, ...(usage.length > 0 ? [`Content-Usage: ${usage.join(", ")}`] : [])];
}

export function renderRobots({ meta }: SiteData): string {
  const training = meta.contentSignal.split(/, */).find((signal) => signal.startsWith("ai-train="));
  return [
    `Sitemap: ${absolute(meta.url, "sitemap.xml")}`,
    "",
    "# Content-Signal (draft-romm-aipref-contentsignals) and Content-Usage",
    "# (draft-ietf-aipref-attach) state how the content may be used.",
    "# `Allow: /` is load-bearing: RFC 9309 defines a group as a user-agent",
    "# line followed by rules, and a parser that does not know the two lines",
    "# discards them, so without this line the group would have no rules at",
    "# all.",
    "User-agent: *",
    ...preferences(meta.contentSignal),
    "Allow: /",
    "",
    ...(training
      ? [
          "# Collection for model training. A crawler named here ignores the",
          "# group above.",
          ...TRAINING_AGENTS.map((agent) => `User-agent: ${agent}`),
          ...preferences(training),
          training === "ai-train=yes" ? "Allow: /" : "Disallow: /",
          "",
        ]
      : []),
  ].join("\n");
}

export function renderSitemap({ content, meta }: SiteData): string {
  const urls = [meta.url, ...(content.pages ?? []).map((page) => absolute(meta.url, `${page.slug}/`))];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.flatMap((url) => ["  <url>", `    <loc>${escapeHtml(url)}</loc>`, "  </url>"]),
    "</urlset>",
    "",
  ].join("\n");
}
