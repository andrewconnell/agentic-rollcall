import { rmSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ContentError, fillPlaceholders, imageFile, loadSite } from "../src/content/load.ts";
import { contentCopy, realSite, SITE_ROOT } from "./helpers.ts";

describe("loadSite with the real content", () => {
  const { content, meta, llms } = realSite();

  it("assembles every section", () => {
    expect(content.product.name).toBe("Rollcall for Agent Readiness");
    expect(content.modes?.items).toHaveLength(2);
    expect(content.howItWorks?.steps).toHaveLength(4);
    expect(content.features?.items).toHaveLength(6);
    expect(content.quickStart?.steps).toHaveLength(4);
    expect(content.faq?.items).toHaveLength(6);
    expect(content.agent?.runbook.href).toBe("llms.txt");
    expect(content.usedOn).toBeUndefined();
  });

  it("fills every placeholder", () => {
    const all = JSON.stringify(content) + JSON.stringify(meta) + llms;
    expect(all).not.toMatch(/\{\{\s*[a-z]+\s*\}\}/);
    expect(content.footer.links[0]).toContain("(https://github.com/andrewconnell/agentic-rollcall)");
    expect(content.agent?.prompt).toContain("https://agentic-rollcall.andrewconnell.com/llms.txt");
  });

  it("reads image sizes from the files", () => {
    expect(content.reportTour?.views.map((v) => v.label)).toEqual(["GitHub job summary", "HTML report"]);
    for (const view of content.reportTour?.views ?? []) expect(view.image).toMatchObject({ width: 1920, height: 1200 });
    expect(meta.socialImage).toMatchObject({ src: "social.png", width: 1200, height: 630 });
  });

  it("uses the version override, else the version in package.json", () => {
    expect(content.product.version).toBe("v9.9.9");
    expect(content.hero.announcement?.label).toBe("v9.9.9 is out. Read the changelog");
    const fromFile = loadSite({ root: SITE_ROOT });
    expect(fromFile.content.product.version).toMatch(/^v\d+\.\d+\.\d+/);
  });

  it("parses quick start code blocks verbatim, without the list indent", () => {
    const step = content.quickStart?.steps[1];
    expect(step?.code?.language).toBe("yaml");
    expect(step?.code?.value.split("\n").slice(0, 2)).toEqual(["name: Agent readiness", ""]);
    expect(step?.code?.value).toContain("\n        with:\n          urls: https://example.com/\n");
    expect(content.quickStart?.steps[0]?.code).toBeUndefined();
  });

  it("keeps feature icons from the heading attributes", () => {
    expect(content.features?.items.map((i) => i.icon)).toEqual(["shield", "merge", "radar", "bot", "book", "lock"]);
  });

  it("puts content images under content/ and the rest under public/", () => {
    expect(imageFile("/s", "images/a.png")).toBe("/s/content/images/a.png");
    expect(imageFile("/s", "social.png")).toBe("/s/public/social.png");
  });
});

describe("loadSite with a version in site.yml", () => {
  it("reads versionFrom relative to the site root", () => {
    const c = contentCopy();
    expect(loadSite({ root: c.root }).content.product.version).toBe("v1.2.3");
  });

  it("accepts a literal version and none at all", () => {
    const c = contentCopy();
    c.edit("content/site.yml", "versionFrom: ../package.json", "version: v2.0.0");
    expect(loadSite({ root: c.root }).content.product.version).toBe("v2.0.0");
    c.edit("content/site.yml", "  version: v2.0.0\n", "");
    c.edit("content/site.yml", /\n  announcement:\n.*\n.*\n/, "\n");
    c.edit("content/site.yml", /^ {2}workflowLine: .*\n/m, "");
    for (const rel of ["content/sections/quick-start.md", "content/llms.txt"]) c.edit(rel, /\{\{version\}\}/g, "v1");
    expect(loadSite({ root: c.root }).content.product.version).toBeUndefined();
  });
});

describe("loadSite optional parts", () => {
  it("drops sections whose files are missing", () => {
    const c = contentCopy();
    for (const s of ["modes", "how-it-works", "features", "quick-start", "faq"]) rmSync(`${c.root}/content/sections/${s}.md`);
    c.edit("content/site.yml", /\nagent:\n(?: {2}.*\n|\n)*?(?=\S)/, "\n");
    c.edit("content/site.yml", /\nreportTour:\n(?: {2}.*\n)*/, "\n");
    const { content } = loadSite({ root: c.root });
    expect(content.modes).toBeUndefined();
    expect(content.howItWorks).toBeUndefined();
    expect(content.features).toBeUndefined();
    expect(content.quickStart).toBeUndefined();
    expect(content.faq).toBeUndefined();
    expect(content.agent).toBeUndefined();
    expect(content.reportTour).toBeUndefined();
    expect(content.usedOn).toBeUndefined();
  });

  it("reads a workflow line, with its placeholders filled", () => {
    const c = contentCopy();
    c.edit("content/site.yml", /^ {2}(?:installCommand|workflowLine): .*$/m, '  workflowLine: "uses: a/b@{{version}}"');
    const { hero } = loadSite({ root: c.root }).content;
    expect(hero.workflowLine).toBe("uses: a/b@v1.2.3");
    expect(hero.installCommand).toBeUndefined();
  });

  it("accepts a used-on title, site logos, a product logo and an svg image", () => {
    const c = contentCopy();
    c.write("content/images/logo.svg", '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24"/>');
    c.edit("content/site.yml", "\nfooter:\n", "\nusedOn:\n  title: Runs on\n  sites:\n    - name: example.com\n      href: https://example.com\n      logo: { src: images/logo.svg, alt: Logo }\n\nfooter:\n");
    c.edit("content/site.yml", "  repoUrl:", "  logo: { src: images/logo.svg, alt: Logo }\n  repoUrl:");
    const { content } = loadSite({ root: c.root });
    expect(content.usedOn?.title).toBe("Runs on");
    expect(content.usedOn?.sites[0]?.logo).toMatchObject({ width: 120, height: 24 });
    expect(content.product.logo?.alt).toBe("Logo");
  });
});

describe("loadSite rejects bad content with a clear message", () => {
  const cases: Array<[string, (c: ReturnType<typeof contentCopy>) => void, RegExp]> = [
    ["a missing site.yml", (c) => c.write("content/site.yml", ""), /content\/site.yml: must be a mapping/],
    ["invalid YAML", (c) => c.write("content/site.yml", "url: [unclosed"), /not valid YAML/],
    ["an unknown top-level key", (c) => c.edit("content/site.yml", "language: en-US", "language: en-US\ncolour: red"), /has unknown key: colour/],
    ["a url without a trailing slash", (c) => c.edit("content/site.yml", "url: https://agentic-rollcall.andrewconnell.com/", "url: https://agentic-rollcall.andrewconnell.com"), /url must end with \//],
    ["an http url", (c) => c.edit("content/site.yml", "repoUrl: https://", "repoUrl: http://"), /product.repoUrl "http:.*" must be an https URL/],
    ["an empty title", (c) => c.edit("content/site.yml", /^title: .*$/m, 'title: ""'), /title must be a non-empty string/],
    ["an unknown placeholder", (c) => c.edit("content/site.yml", "{{version}} is out", "{{release}} is out"), /unknown or unset placeholder \{\{release\}\}/],
    ["an unknown icon", (c) => c.edit("content/site.yml", "icon: bot", "icon: robot"), /hero.actions\[1\].icon "robot" is not an icon/],
    ["no hero actions", (c) => c.edit("content/site.yml", /  actions:\n(?: {4}.*\n)+/, "  actions: []\n"), /hero.actions must have at least 1 item/],
    ["a bad action href", (c) => c.edit("content/site.yml", 'href: "#quick-start"', "href: javascript:alert(1)"), /must be an https URL, a #fragment or a site path/],
    ["a missing image", (c) => c.edit("content/site.yml", "images/tour-summary-dark.png", "images/nope.png"), /reportTour.views\[0\].image.srcDark images\/nope.png not found/],
    ["light and dark images of different sizes", (c) => c.edit("content/site.yml", "srcDark: images/tour-summary-dark.png", "srcDark: social.png"), /they must match/],
    ["a tour still with no video beside it", (c) => rmSync(`${c.root}/content/images/tour-html.webm`), /reportTour.views\[1\].image images\/tour-html.webm not found beside images\/tour-html.png/],
    ["a tour still that is not a png", (c) => c.edit("content/site.yml", "src: images/tour-html.png", "src: favicon.svg"), /reportTour.views\[1\].image favicon.svg must be a .png/],
    ["an image that is not png or svg", (c) => { c.write("content/images/x.gif", "GIF89a"); c.edit("content/site.yml", "images/tour-summary-dark.png", "images/x.gif"); }, /images must be .png or .svg/],
    ["a bad content signal", (c) => c.edit("content/site.yml", 'contentSignal: "search=yes, ai-input=yes, ai-train=no"', 'contentSignal: "train please"'), /contentSignal "train please" must look like/],
    ["a bad twitter handle", (c) => c.edit("content/site.yml", '"@andrewconnell_"', "andrewconnell_"), /author.twitter "andrewconnell_" must be an @handle/],
    ["both version and versionFrom", (c) => c.edit("content/site.yml", "versionFrom: ../package.json", "versionFrom: ../package.json\n  version: v1.0.0"), /set version or versionFrom, not both/],
    ["both an install command and a workflow line", (c) => c.edit("content/site.yml", /^ {2}(?:installCommand|workflowLine): .*$/m, '  installCommand: npx tool\n  workflowLine: "uses: a/b@v1"'), /hero set installCommand or workflowLine, not both/],
    ["a versionFrom file that is missing", (c) => c.edit("content/site.yml", "versionFrom: ../package.json", "versionFrom: ../nope.json"), /versionFrom: ..\/nope.json does not exist/],
    ["a non-list keyword field", (c) => c.edit("content/site.yml", /^keywords: .*$/m, "keywords: dns"), /keywords must be a list/],
    ["an empty keyword", (c) => c.edit("content/site.yml", /^keywords: .*$/m, 'keywords: [""]'), /keywords\[0\] must be a non-empty string/],
    ["an empty footer link", (c) => c.edit("content/site.yml", '    - "[Setup guide]({{repo}}#quick-start)"', '    - ""'), /footer.links\[1\] must be a non-empty string/],
    ["a missing llms.txt", (c) => c.write("content/llms.txt", "no title here"), /content\/llms.txt: must start with a "# " title/],
    ["a section with an unknown front matter key", (c) => c.edit("content/sections/features.md", "navLabel: Features", "navLabel: Features\nsubtitle: x"), /features.md: front matter has unknown key: subtitle/],
    ["a feature with an unknown icon", (c) => c.edit("content/sections/features.md", "{icon=merge}", "{icon=cake}"), /"cake" is not an icon/],
    ["a feature with an unknown attribute", (c) => c.edit("content/sections/features.md", "{icon=merge}", "{icon=layers color=red}"), /has unknown attributes: color/],
    ["a header label for the modes, which have no link", (c) => c.edit("content/sections/modes.md", "title:", "navLabel: Modes\ntitle:"), /unknown key: navLabel/],
    ["a how-it-works step with attributes", (c) => c.edit("content/sections/how-it-works.md", "## Match the checks", "## Match the checks {icon=radar}"), /takes no \{…\} attributes/],
    ["a quick start step numbered by hand", (c) => c.edit("content/sections/quick-start.md", /\n1\. Run it/, "\n5. Push"), /number every list item "1\."/],
  ];

  for (const [name, breakIt, message] of cases) {
    it(`fails on ${name}`, () => {
      const c = contentCopy();
      breakIt(c);
      expect(() => loadSite({ root: c.root })).toThrow(message);
    });
  }

  it("fails on a question without a question mark", () => {
    const c = contentCopy();
    c.edit("content/sections/faq.md", /^(## .+)\?$/m, "$1");
    expect(() => loadSite({ root: c.root })).toThrow(/faq\.md.*must be a question/s);
  });

  it("throws ContentError, so the build prints a content message and not a stack", () => {
    const c = contentCopy();
    c.write("content/site.yml", "");
    expect(() => loadSite({ root: c.root })).toThrow(ContentError);
  });

  it("fails when site.yml does not exist", () => {
    expect(() => loadSite({ root: "/nonexistent" })).toThrow(/content\/site.yml: not found/);
  });

  it("fails when llms.txt does not exist", async () => {
    const c = contentCopy();
    rmSync(`${c.root}/content/llms.txt`);
    expect(() => loadSite({ root: c.root })).toThrow(/content\/llms.txt: not found/);
  });
});

describe("fillPlaceholders", () => {
  it("fills known names, allowing spaces, and leaves single braces alone", () => {
    expect(fillPlaceholders("{{ a }}/{{a}} repos/{owner}", { a: "x" }, "f")).toBe("x/x repos/{owner}");
  });

  it("rejects an unset value", () => {
    expect(() => fillPlaceholders("{{npm}}", { npm: undefined }, "f")).toThrow(/f: unknown or unset placeholder \{\{npm\}\}/);
  });
});
