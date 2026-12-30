// The build env that turns analytics on, the note in site.yml, and
// the tags and footer note each combination emits.
import { describe, expect, it } from "vitest";
import { analyticsEnv, ContentError, loadSite, type AnalyticsEnv } from "../src/content/load.ts";
import type { Analytics, SiteData } from "../src/content/types.ts";
import { AHREFS_SCRIPT, analyticsTags, renderHead } from "../src/generate/head.ts";
import { renderMarkdown } from "../src/generate/markdown.ts";
import { contentCopy, realSite, SITE_ROOT } from "./helpers.ts";

const KEY = "test-ahrefs-key";
const ON: AnalyticsEnv = { on: true, ahrefsKey: KEY };

const load = (root: string, analytics?: AnalyticsEnv) => loadSite({ root, version: "v9.9.9", analytics });

describe("analyticsEnv", () => {
  it("turns analytics on only for SITE_ANALYTICS=on", () => {
    expect(analyticsEnv({})).toEqual({ on: false });
    expect(analyticsEnv({ SITE_ANALYTICS: "true", AHREFS_ANALYTICS_ID: KEY }).on).toBe(false);
    expect(analyticsEnv({ SITE_ANALYTICS: " on\n" }).on).toBe(true);
  });

  it("reads the Ahrefs key from AHREFS_ANALYTICS_ID, trimmed", () => {
    expect(analyticsEnv({ SITE_ANALYTICS: "on", AHREFS_ANALYTICS_ID: ` ${KEY}\n` })).toEqual({ on: true, ahrefsKey: KEY });
  });

  it("takes an empty key as unset, which is how GitHub passes a variable that does not exist", () => {
    expect(analyticsEnv({ SITE_ANALYTICS: "on", AHREFS_ANALYTICS_ID: "" })).toEqual({ on: true });
    expect(analyticsEnv({ SITE_ANALYTICS: "on", AHREFS_ANALYTICS_ID: " " })).toEqual({ on: true });
  });
});

describe("the analytics a build turns on", () => {
  it("are none by default", () => {
    expect(realSite().content.analytics).toBeUndefined();
    expect(load(SITE_ROOT, { on: false, ahrefsKey: KEY }).content.analytics).toBeUndefined();
  });

  it("are Ahrefs and the footer note, with SITE_ANALYTICS=on and a key", () => {
    const a = load(SITE_ROOT, ON).content.analytics;
    expect(a?.ahrefsKey).toBe(KEY);
    expect(a?.privacyNote).toMatch(/without cookies/);
    expect(a?.privacyNote).toMatch(/\/blob\/main\/docs\/site\.md#analytics/);
  });

  it("are none without a key: no tag and no footer note", () => {
    const site = load(SITE_ROOT, { on: true });
    expect(site.content.analytics).toBeUndefined();
    expect(analyticsTags(site)).toEqual([]);
    expect(renderMarkdown(site)).not.toMatch(/without cookies/);
  });

  it("are none for a site without the analytics block", () => {
    const c = contentCopy();
    c.edit("content/site.yml", /\nanalytics:\n(?: {2}.*\n|\n)*/, "\n");
    expect(load(c.root, ON).content.analytics).toBeUndefined();
  });

  it("fail the build on a malformed key, naming the variable and not site.yml", () => {
    const bad = () => load(SITE_ROOT, { on: true, ahrefsKey: 'abc"defgh' });
    expect(bad).toThrow(ContentError);
    expect(bad).toThrow(/^AHREFS_ANALYTICS_ID must be an Ahrefs data key/);
  });

  const bad: [string, (c: ReturnType<typeof contentCopy>) => void, RegExp][] = [
    ["a key kept in site.yml", (c) => c.edit("content/site.yml", "  privacyNote:", `  ahrefsKey: ${KEY}\n  privacyNote:`), /analytics has unknown key: ahrefsKey/],
    ["an empty privacy note", (c) => c.edit("content/site.yml", /\n {2}privacyNote: >-\n(?: {4}.*\n)*/, '\n  privacyNote: ""\n'), /analytics.privacyNote must be a non-empty string/],
  ];
  for (const [name, breakIt, message] of bad) {
    it(`fail the build on ${name}, also with analytics off`, () => {
      const c = contentCopy();
      breakIt(c);
      expect(() => load(c.root)).toThrow(ContentError);
      expect(() => load(c.root)).toThrow(message);
    });
  }
});

/** The real site with the given analytics, for the tag matrix. */
function siteWith(analytics: Analytics | undefined): SiteData {
  const site = realSite();
  return { ...site, content: { ...site.content, ...(analytics ? { analytics } : {}) } };
}

const scripts = (html: string) => html.match(/<script\b[^>]*>/g)?.filter((t) => !t.includes("application/ld+json")) ?? [];

describe("analytics tags", () => {
  it("are absent from a build with analytics off", () => {
    const site = realSite();
    expect(site.content.analytics).toBeUndefined();
    expect(analyticsTags(site)).toEqual([]);
    expect(scripts(renderHead(site))).toEqual([]);
  });

  it("emit exactly the Ahrefs tag for an Ahrefs key", () => {
    const tags = analyticsTags(siteWith({ ahrefsKey: "test-ahrefs-key", privacyNote: "n" }));
    expect(tags).toEqual([`<script src="${AHREFS_SCRIPT}" data-key="test-ahrefs-key" data-no-link-click async></script>`]);
  });

  it("escape the key, even one the loader would refuse", () => {
    const [ahrefs] = analyticsTags(siteWith({ ahrefsKey: `a"><x`, privacyNote: "n" }));
    expect(ahrefs).toContain(`data-key="a&quot;&gt;&lt;x"`);
  });

  it("put the real config into the head as the only analytics script", () => {
    expect(scripts(renderHead(loadSite({ root: SITE_ROOT, analytics: ON })))).toEqual([`<script src="${AHREFS_SCRIPT}" data-key="test-ahrefs-key" data-no-link-click async>`]);
  });
});

describe("the privacy note in index.md", () => {
  it("is absent with analytics off and present with them on", () => {
    expect(renderMarkdown(realSite())).not.toMatch(/without cookies/);
    const md = renderMarkdown(loadSite({ root: SITE_ROOT, version: "v9.9.9", analytics: ON }));
    expect(md.trimEnd().split("\n\n").at(-1)).toMatch(/^This site uses Ahrefs Web Analytics, which counts visits without cookies .*\(https:\/\/github\.com\/.*#analytics\)\.$/);
  });
});
