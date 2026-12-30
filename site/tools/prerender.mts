// The last build step (npm run build): renders the app to static HTML and
// writes the files agents and crawlers read. Runs after `vite build`
// (the client, into dist/) and `vite build --ssr` (the renderer, into
// .build/ssr/).
//
//   dist/index.html   the page, prerendered, with head tags and JSON-LD
//   dist/index.md     the page as Markdown
//   dist/<page>/      the same two files for each page in content/pages/
//   dist/llms.txt     the agent runbook
//   dist/robots.txt   with the Content-Signal from site.yml
//   dist/sitemap.xml
//   dist/.well-known/ the skill, the skills index and the AI catalog
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { analyticsEnv, loadSite } from "../src/content/load.ts";
import type { SiteContent } from "../src/content/types.ts";
import { renderRobots, renderSitemap } from "../src/generate/crawl.ts";
import { AI_CATALOG_PATH, renderAiCatalog, renderSkill, renderSkillsIndex, skillPath, SKILLS_INDEX_PATH } from "../src/generate/discovery.ts";
import { LLMS_PATH, MARKDOWN_PATH } from "../src/generate/head.ts";
import { renderMarkdown, renderTextPage } from "../src/generate/markdown.ts";
import { renderPage } from "../src/generate/page.ts";
import { strayDotPaths } from "./dot-paths.mts";

const root = join(import.meta.dirname, "..");
// SITE_DIST matches vite.config.mts: the analytics test build goes elsewhere
const dist = join(root, process.env.SITE_DIST || "dist");

async function main(): Promise<void> {
  const data = loadSite({ root, version: process.env.SITE_VERSION || undefined, analytics: analyticsEnv(process.env) });
  const entry = join(root, ".build", "ssr", "entry-server.js");
  if (!existsSync(entry)) throw new Error(`${entry} is missing; run the SSR build first`);
  const { render } = (await import(pathToFileURL(entry).href)) as { render: (content: SiteContent, slug?: string) => string };

  const indexPath = join(dist, "index.html");
  const template = readFileSync(indexPath, "utf8");
  writeFileSync(indexPath, renderPage(template, render(data.content), data));
  for (const page of data.content.pages ?? []) {
    const dir = join(dist, page.slug);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), renderPage(template, render(data.content, page.slug), data, page));
    writeFileSync(join(dir, MARKDOWN_PATH), renderTextPage(data, page));
  }
  writeFileSync(join(dist, MARKDOWN_PATH), renderMarkdown(data));
  writeFileSync(join(dist, LLMS_PATH), data.llms);
  writeFileSync(join(dist, "robots.txt"), renderRobots(data));
  writeFileSync(join(dist, "sitemap.xml"), renderSitemap(data));

  const skill = join(dist, skillPath(data.skill.name));
  mkdirSync(dirname(skill), { recursive: true });
  writeFileSync(skill, renderSkill(data));
  // the digest is of the file on disk, which is what the site serves
  writeFileSync(join(dist, SKILLS_INDEX_PATH), renderSkillsIndex(data, readFileSync(skill)));
  writeFileSync(join(dist, AI_CATALOG_PATH), renderAiCatalog(data));

  const stray = strayDotPaths(dist);
  if (stray.length > 0) throw new Error(`the site would publish ${stray.join(", ")}; only .well-known may start with a dot. Delete it from public/ (git may ignore it, as it does .DS_Store)`);
  for (const file of ["favicon.svg", data.meta.socialImage.src]) {
    if (!existsSync(join(dist, file))) throw new Error(`dist/${file} is missing; it belongs in public/`);
  }
  const a = data.content.analytics;
  const systems = a && [a.ahrefsKey && "Ahrefs", a.cloudflareToken && "Cloudflare", a.ga4Id && "GA4", a.clarityId && "Clarity", a.appInsights && "App Insights"];
  console.log(`prerendered ${data.meta.url} (${data.content.product.version ?? "no version"}) into ${dist}; analytics: ${systems ? systems.filter(Boolean).join(", ") : "none"}`);
}

main().catch((err: unknown) => {
  console.error(`prerender: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
