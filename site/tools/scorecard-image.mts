// Draws content/images/scorecard-light.png and scorecard-dark.png from a
// scorecard on stdin: GitHub renders the markdown, and Chromium takes a
// picture of the part from the title to the end of "Fix first". The text
// is sent to GitHub's markdown API, so give it the sample only.
//
// From the repo root:
//   node scripts/sample-scorecard.mts | npm --prefix site run --silent scorecard-image
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const root = join(import.meta.dirname, "..");
const WIDTH = 960;
const THEMES = ["light", "dark"] as const;

const [top, ...sections] = readFileSync(0, "utf8").split(/^(?=### |<details>)/m);
const fixFirst = sections.find((s) => s.startsWith("### Fix first"));
if (!top?.startsWith("## ") || !fixFirst) {
  console.error('scorecard-image: stdin holds no scorecard with a "Fix first" section');
  process.exit(1);
}
const html = execFileSync("gh", ["api", "markdown", "-f", "mode=gfm", "-F", "text=@-"], { input: top + fixFirst, encoding: "utf8" });

const browser = await chromium.launch();
try {
  for (const theme of THEMES) {
    const css = readFileSync(join(root, "node_modules", "github-markdown-css", `github-markdown-${theme}.css`), "utf8");
    const page = await browser.newPage({ viewport: { width: WIDTH, height: 800 }, deviceScaleFactor: 2 });
    await page.setContent(`<!doctype html><style>${css} body { margin: 0; } .markdown-body { padding: 28px 32px; }</style><article class="markdown-body">${html}</article>`);
    const path = join(root, "content", "images", `scorecard-${theme}.png`);
    await page.locator("article").screenshot({ path });
    console.log(`wrote ${path}`);
  }
} finally {
  await browser.close();
}
