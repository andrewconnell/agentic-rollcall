import { describe, expect, it } from "vitest";
import { loadSite } from "../src/content/load.ts";
import { findPage } from "../src/content/pages.ts";
import { parsePage } from "../src/content/parse-markdown.ts";
import { render } from "../src/entry-server";
import { renderSitemap } from "../src/generate/crawl.ts";
import { agentLinks, renderHead } from "../src/generate/head.ts";
import { buildJsonLd } from "../src/generate/jsonld.ts";
import { renderTextPage } from "../src/generate/markdown.ts";
import { plainText } from "../src/generate/urls.ts";
import { contentCopy, realSite, SITE_ROOT } from "./helpers.ts";

const site = realSite();
const { content } = site;
const URL_ = "https://agentic-rollcall.andrewconnell.com/";
const pages = content.pages ?? [];
const page = (slug: string) => pages.find((p) => p.slug === slug)!;
const hrefs = (html: string) => [...html.matchAll(/<a\b[^>]*\bhref="([^"]*)"/g)].map((m) => m[1] ?? "");
const blockText = (slug: string) => page(slug).blocks.flatMap((b) => (b.kind === "list" ? b.items : [b.text])).map(plainText);

describe("parsePage", () => {
  it("reads headings, paragraphs over several lines, and lists", () => {
    expect(parsePage("One\nline.\n\n## Title\n\n- a\n  more\n- b\n\nEnd.\n", "x.md")).toEqual([
      { kind: "paragraph", text: "One line." },
      { kind: "heading", text: "Title" },
      { kind: "list", items: ["a more", "b"] },
      { kind: "paragraph", text: "End." },
    ]);
  });

  it.each([
    ["# Top", /x\.md:3: only ## headings/],
    ["1. one", /x\.md:3: .*"- "/],
    ["```sh", /x\.md:3: .*code block/],
    ["<!-- a note -->", /x\.md:3: .*not supported/],
    ["<https://example.com>", /x\.md:3: .*not supported/],
    ["> quote", /x\.md:3: .*not supported/],
    ["| a | b |", /x\.md:3: .*not supported/],
    ["---", /x\.md:3: .*not supported/],
    ["1) one", /x\.md:3: .*"- "/],
    ["- a\n  - nested", /x\.md:4: .*nested/],
    ["## A `code` title", /x\.md:3: .*plain text/],
    ["## A [link](https://example.com)", /x\.md:3: .*plain text/],
    ["An *italic* word", /x\.md:3: .*not supported/],
    ["A _word_ here", /x\.md:3: .*not supported/],
    ["**[a](https://example.com)**", /x\.md:3: .*not supported/],
    ["[a](https://example.com \"title\")", /x\.md:3: .*not supported/],
    ["[a][1]", /x\.md:3: .*not supported/],
    ["", /x\.md: has no text/],
  ])("rejects %j", (line, message) => {
    expect(() => parsePage(line ? `Text.\n\n${line}` : "", "x.md")).toThrow(message);
  });
});

describe("inline text of a page", () => {
  it("takes links, code and bold, and underscores and asterisks inside code", () => {
    const line = "A **bold** [link](https://example.com/a_b_c), `GITHUB_TOKEN_X` and `*`, 2 * 3 * 4.";
    expect(parsePage(line, "x.md")).toEqual([{ kind: "paragraph", text: line }]);
  });
});

describe("the text pages", () => {
  it("are about, contact and privacy", () => {
    expect(pages.map((p) => [p.slug, p.type])).toEqual([["about", "AboutPage"], ["contact", "ContactPage"], ["privacy", "WebPage"]]);
  });

  it("rejects an unknown page type", () => {
    const copy = contentCopy();
    copy.edit("content/pages/about.md", "type: AboutPage", "type: Page");
    expect(() => loadSite({ root: copy.root })).toThrow(/pages\/about\.md: type/);
  });

  it("are found by their path, with or without the last slash", () => {
    expect(findPage(content, "/about/")?.slug).toBe("about");
    expect(findPage(content, "/about")?.slug).toBe("about");
    expect(findPage(content, "/about/index.html")?.slug).toBe("about");
    expect(findPage(content, "/")).toBeUndefined();
    expect(findPage(content, "/index.html")).toBeUndefined();
  });

  describe.each(["about", "contact", "privacy"])("/%s/", (slug) => {
    const html = render(content, slug);
    const head = renderHead(site, page(slug));
    const url = `${URL_}${slug}/`;

    it("has at least 500 characters of its own text, and one h1", () => {
      expect(blockText(slug).join(" ").length).toBeGreaterThanOrEqual(500);
      expect(html.match(/<h1\b/g)).toHaveLength(1);
    });

    it("publishes no email address", () => {
      expect(html + renderTextPage(site, page(slug))).not.toMatch(/mailto:|[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
    });

    it("has its own title, description, canonical URL and markdown link", () => {
      expect(head).toContain(`<title>${page(slug).title} | Rollcall for Agent Readiness</title>`);
      expect(head).toContain(`<meta name="description" content="${page(slug).description}" />`);
      expect(head).toContain(`<link rel="canonical" href="${url}" />`);
      expect(head).toContain(`<meta property="og:url" content="${url}" />`);
      expect(head).toContain(`<link rel="alternate" type="text/markdown" href="${url}index.md" />`);
      expect(agentLinks(site, page(slug))).toContain(`href="${url}index.md"`);
      expect(head).not.toContain(`href="${URL_}index.md"`);
    });

    it("is described by JSON-LD of its own type", () => {
      const node = buildJsonLd(site, page(slug))["@graph"].find((n) => n["@id"] === `${url}#webpage`);
      expect(node).toMatchObject({ "@type": page(slug).type, url, name: page(slug).title, isPartOf: { "@id": `${URL_}#website` } });
      // every reference points at a node of this page
      const graph = buildJsonLd(site, page(slug))["@graph"];
      const ids = new Set(graph.map((n) => n["@id"]));
      for (const [, id] of JSON.stringify(graph).matchAll(/\{"@id":"([^"]+)"\}/g)) expect(ids).toContain(id);
    });

    // a relative link that works on the home page points under /about/ here
    it("has only links that work from its own address", () => {
      for (const href of hrefs(html)) expect(href).toMatch(/^(https:\/\/|\/|#main$)/);
      expect(hrefs(html)).toContain("/#features");
      expect(hrefs(html)).toContain("/");
    });

    it("has a markdown version with every block", () => {
      const md = renderTextPage(site, page(slug));
      expect(md.startsWith(`# ${page(slug).title}\n\n> `)).toBe(true);
      for (const text of blockText(slug)) expect(plainText(md)).toContain(text);
    });

    it("is in the sitemap and llms.txt", () => {
      expect(renderSitemap(site)).toContain(`<loc>${url}</loc>`);
      expect(site.llms).toContain(`(${url}index.md)`);
    });
  });

  it("are linked from the footer of every page", () => {
    for (const html of [render(content), ...pages.map((p) => render(content, p.slug))]) {
      const footer = html.slice(html.indexOf("<footer"));
      for (const { slug } of pages) expect(hrefs(footer)).toContain(`/${slug}/`);
    }
  });
});

describe("the privacy page", () => {
  const load = (on: boolean) => loadSite({ root: SITE_ROOT, analytics: { on, ids: { AHREFS_ANALYTICS_ID: "test-ahrefs-key" } } });
  const text = (on: boolean) => renderTextPage(load(on), load(on).content.pages!.find((p) => p.slug === "privacy")!);

  it("says what the footer note says when the build counts visits", () => {
    const note = plainText(load(true).content.analytics!.privacyNote).replace(/\s+/g, " ");
    expect(plainText(text(true)).replace(/\s+/g, " ")).toContain(note);
    expect(text(true)).not.toContain("runs no analytics");
  });

  it("says that a build without analytics has none", () => {
    expect(text(false)).toContain("This copy of the site runs no analytics.");
    expect(text(false)).not.toContain("Cookie Preferences");
  });

  it("links the cookie preferences in a paragraph of their own, and does not deny cookies", () => {
    expect(text(true)).toContain("\n\n[Privacy policy](https://www.andrewconnell.com/pages/privacy-policy/) [Cookie Preferences](https://www.andrewconnell.com/#cookie-preferences)\n");
    expect(text(true)).not.toMatch(/sets no cookies|without cookies/);
  });
});
