// Records the homepage's report tours from a real run: the scorecard as
// GitHub shows it in a job summary (light and dark), and report.html.
// Writes a still, a .webm and an .mp4 of each to content/images/, and the
// README's two GIFs to docs/images/: GitHub plays no video from a README.
//
//   gh run download <run id> --name agentic-rollcall --dir <folder>
//   npm --prefix site run report-tour -- <folder>
//
// Needs ffmpeg, an authenticated gh (GitHub's markdown API draws the
// scorecard) and Playwright's Chromium. The scorecard is sent to GitHub.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Browser, type Page } from "@playwright/test";

const root = join(import.meta.dirname, "..");
const VIEW = { width: 960, height: 600 };
const FPS = 30;

type Step =
  | { hold: number } // seconds
  | { scrollTo: string | 0; seconds: number; below?: number } // `below`: px further down
  | { toggle: string };

interface Tour {
  name: string;
  /** The README's GIF of this tour, if it shows one. */
  gif?: string;
  open(page: Page): Promise<unknown>;
  steps: Step[];
}

// The tours show only this project's own words, so they open the table of
// all rules and nothing else. The failing rules, the warnings and the
// disagreements quote the scanners: they stay closed, or are hidden where
// report.html shows them open.
function summaryTour(theme: "light" | "dark", html: string): Tour {
  const css = readFileSync(join(root, "node_modules", "github-markdown-css", `github-markdown-${theme}.css`), "utf8");
  const allRules = "details:has(> summary:has-text('All rules'))";
  return {
    name: `tour-summary-${theme}`,
    ...(theme === "light" ? { gif: "report-job-summary" } : {}),
    open: (page) =>
      page.setContent(
        `<!doctype html><style>${css} body { margin: 0; } .markdown-body { padding: 28px 32px; min-height: 100vh; box-sizing: border-box; }</style><article class="markdown-body">${html}</article>`,
      ),
    steps: [
      { hold: 2.2 },
      { scrollTo: "h3:has-text('Fix first')", seconds: 1.2 },
      { hold: 1.6 },
      { toggle: allRules },
      { hold: 0.5 },
      { scrollTo: allRules, seconds: 1.2 },
      { hold: 1.2 },
      { scrollTo: allRules, below: 1100, seconds: 4.5 },
      { hold: 1 },
      { scrollTo: 0, seconds: 1.2 },
      { toggle: allRules },
      { hold: 0.4 },
    ],
  };
}

function htmlTour(dir: string): Tour {
  const discovery = "details.category >> nth=0";
  return {
    name: "tour-html",
    gif: "report-html",
    open: async (page) => {
      await page.goto(pathToFileURL(join(dir, "report.html")).href);
      await page.evaluate(() => {
        for (const d of document.querySelectorAll("details")) d.open = false;
        for (const s of document.querySelectorAll("section")) {
          if (/^(\d+ warnings?|Scanners disagree)$/.test(s.querySelector("h2")?.textContent ?? "")) s.hidden = true;
        }
      });
    },
    steps: [
      { hold: 2.2 },
      { scrollTo: "section:has(> h2:text-is('Fix first'))", seconds: 1.4 },
      { hold: 2 },
      { scrollTo: "section:has(> h2:has-text('All '))", seconds: 1.4 },
      { hold: 1 },
      { toggle: discovery },
      { hold: 0.6 },
      { scrollTo: discovery, below: 380, seconds: 3.2 },
      { hold: 1.2 },
      { scrollTo: 0, seconds: 1.4 },
      { toggle: discovery },
      { hold: 0.4 },
    ],
  };
}

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

function encoder(file: string, args: string[]) {
  const child = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-", ...args, "-an", file], {
    stdio: ["pipe", "ignore", "inherit"],
  });
  return { stdin: child.stdin, done: once(child, "close").then(([code]) => { if (code !== 0) throw new Error(`ffmpeg exit ${code}: ${file}`); }) };
}

async function record(browser: Browser, tour: Tour): Promise<void> {
  const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: 2 });
  await tour.open(page);
  await page.evaluate(() => document.fonts.ready);
  const base = join(root, "content", "images", tour.name);
  const encoders = [
    encoder(`${base}.webm`, ["-c:v", "libvpx-vp9", "-crf", "38", "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuv420p"]),
    encoder(`${base}.mp4`, ["-vf", "scale=1440:-2:flags=lanczos", "-c:v", "libx264", "-crf", "33", "-preset", "veryslow", "-tune", "animation", "-pix_fmt", "yuv420p", "-movflags", "+faststart"]),
  ];
  if (tour.gif) {
    const filter = "fps=10,scale=800:-2:flags=area,split[a][b];[a]palettegen=max_colors=64:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle";
    encoders.push(encoder(join(root, "..", "docs", "images", `${tour.gif}.gif`), ["-vf", filter]));
  }
  let frame = await page.screenshot();
  writeFileSync(`${base}.png`, frame);
  let frames = 0;
  const emit = async () => {
    frames++;
    for (const { stdin } of encoders) if (!stdin.write(frame)) await once(stdin, "drain");
  };
  for (const step of tour.steps) {
    if ("toggle" in step) {
      await page.locator(step.toggle).evaluate((d) => { (d as HTMLDetailsElement).open = !(d as HTMLDetailsElement).open; });
      frame = await page.screenshot();
    } else if ("hold" in step) {
      for (let i = 0; i < step.hold * FPS; i++) await emit();
    } else {
      const from = await page.evaluate(() => scrollY);
      const top = step.scrollTo === 0 ? 0 : from - 24 + (step.below ?? 0) + (await page.locator(step.scrollTo).evaluate((e) => e.getBoundingClientRect().top));
      const to = Math.max(0, Math.min(top, await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)));
      const count = Math.round(step.seconds * FPS);
      for (let i = 1; i <= count; i++) {
        await page.evaluate((y) => scrollTo({ top: y, behavior: "instant" }), Math.round((from + (to - from) * ease(i / count)) * 2) / 2);
        frame = await page.screenshot();
        await emit();
      }
    }
  }
  for (const { stdin } of encoders) stdin.end();
  await Promise.all(encoders.map((e) => e.done));
  await page.close();
  console.log(`${tour.name}: ${(frames / FPS).toFixed(1)} s`);
}

const dir = process.argv[2] && resolve(process.env.INIT_CWD ?? ".", process.argv[2]);
if (!dir) {
  console.error("report-tour: name the folder of a downloaded agentic-rollcall artifact");
  process.exit(1);
}
const html = execFileSync("gh", ["api", "markdown", "-f", "mode=gfm", "-F", "text=@-"], { input: readFileSync(join(dir, "scorecard.md")), encoding: "utf8" });
const browser = await chromium.launch();
try {
  await Promise.all([summaryTour("light", html), summaryTour("dark", html), htmlTour(dir)].map((t) => record(browser, t)));
} finally {
  await browser.close();
}
