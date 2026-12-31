import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { openPage, settle } from "./helpers";

test.describe("theme", () => {
  test("follows the system scheme before any pick", async ({ page }) => {
    await openPage(page, "dark");
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await openPage(page, "light");
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
  });

  test("sets the dark class before first paint, with no flash", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    // record <html>'s class from a script at the very top of <body>: it
    // runs before the body is parsed, so before anything can be painted
    await page.route("/", async (route) => {
      const res = await route.fetch();
      const html = (await res.text()).replace("<body>", "<body><script>window.__bodyClass = document.documentElement.className;</script>");
      await route.fulfill({ response: res, body: html });
    });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/");
    const bodyClass = await page.evaluate(() => (window as unknown as { __bodyClass: string }).__bodyClass);
    expect(bodyClass).toContain("dark");
  });

  test("the toggle switches the theme and persists the pick", async ({ page }) => {
    await openPage(page, "light");
    const toggle = page.getByRole("button", { name: "Switch to dark theme" });
    await toggle.click();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("dark");
    await page.reload();
    await settle(page);
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await page.getByRole("button", { name: "Switch to light theme" }).click();
    await expect(page.locator("html")).not.toHaveClass(/\bdark\b/);
    expect(await page.evaluate(() => localStorage.getItem("theme"))).toBe("light");
  });
});

test.describe("copy buttons", () => {
  test("copy the workflow line and a quick start snippet", async ({ page, context, browserName }) => {
    test.skip(browserName !== "chromium", "clipboard permissions are chromium-only");
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openPage(page, "light");
    await page.getByRole("button", { name: "Copy workflow line" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("uses: andrewconnell/agentic-rollcall@v0.0.0");
    await expect(page.getByText("Copied").first()).toBeAttached();
    await page.getByRole("button", { name: "Copy yaml snippet" }).first().click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^name: Agent readiness\n[\s\S]*uses: andrewconnell\/agentic-rollcall@v0\.0\.0\n/);
  });
});

test.describe("agent tabs", () => {
  test("switch between the workflow line and the agent prompt, by mouse and keyboard", async ({ page }) => {
    await openPage(page, "light");
    const workflow = page.getByRole("tab", { name: "Workflow" });
    const agent = page.getByRole("tab", { name: "Agent" });
    await expect(workflow).toHaveAttribute("aria-selected", "true");
    await agent.click();
    await expect(page.getByRole("tabpanel", { name: "Agent" })).toContainText("https://agentic-rollcall.andrewconnell.com/llms.txt");
    await agent.press("ArrowLeft");
    await expect(workflow).toBeFocused();
    await expect(page.getByRole("tabpanel", { name: "Workflow" })).toContainText("uses: andrewconnell/agentic-rollcall@v0.0.0");
  });
});

test.describe("report tour", () => {
  const playing = (el: HTMLVideoElement) => !el.paused && el.currentTime > 0;

  test("plays the open tab's video for the active theme only, and pauses", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark", reducedMotion: "no-preference" });
    const fetched: string[] = [];
    page.on("request", (r) => { if (/\.(webm|mp4)$/.test(r.url())) fetched.push(new URL(r.url()).pathname); });
    await page.goto("/");
    const tour = page.getByRole("tabpanel", { name: "GitHub job summary" });
    await tour.scrollIntoViewIfNeeded();
    await expect.poll(() => tour.locator("video").nth(1).evaluate(playing)).toBe(true);
    expect([...new Set(fetched)]).toEqual(["/images/tour-summary-dark.webm"]);
    await page.getByRole("tab", { name: "HTML report" }).click();
    const video = page.getByRole("tabpanel", { name: "HTML report" }).locator("video");
    await expect.poll(() => video.evaluate(playing)).toBe(true);
    await page.getByRole("button", { name: "Pause the video" }).click();
    expect(await video.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
  });

  test("shows a still and loads no video with reduced motion", async ({ page }) => {
    await openPage(page, "light");
    await expect(page.getByRole("button", { name: "Play the video" })).toBeAttached();
    await expect(page.locator("video")).toHaveCount(0);
  });
});

test.describe("navigation", () => {
  test("header links jump to their sections", async ({ page, isMobile }) => {
    test.skip(isMobile, "the section links are hidden on narrow screens");
    await openPage(page, "light");
    for (const [label, id] of [["How it works", "how-it-works"], ["Features", "features"], ["Quick start", "quick-start"]]) {
      await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(new RegExp(`#${id}$`));
      await expect(page.locator(`#${id}-title`)).toBeInViewport();
    }
  });

  test("the hero's setup button jumps to the quick start", async ({ page }) => {
    await openPage(page, "light");
    await page.getByRole("link", { name: "Read the setup guide" }).click();
    await expect(page.locator("#quick-start-title")).toBeInViewport();
  });

  test("the header links fit on one line at the narrowest width that shows them", async ({ page, isMobile }) => {
    test.skip(isMobile, "the section links are hidden on narrow screens");
    await page.setViewportSize({ width: 768, height: 720 });
    await openPage(page, "light");
    const links = page.getByRole("navigation", { name: "Sections" }).getByRole("link");
    await expect(links.last()).toHaveText("Support");
    const lines = await links.evaluateAll((els) =>
      els.map((el) => {
        const text = document.createRange();
        text.selectNodeContents(el);
        return text.getClientRects().length;
      }),
    );
    expect(lines).toEqual(lines.map(() => 1));
    const clipped = await page.locator('header a[href="#top"]').evaluate((el) => [el, ...el.children].some((e) => e.scrollWidth > e.clientWidth && getComputedStyle(e).display !== "inline"));
    expect(clipped, "the product name is cut off").toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  });

  test("the header shows the whole product name on the narrowest phones", async ({ page, isMobile }) => {
    test.skip(!isMobile, "wider screens have their own check above");
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 812 });
      await openPage(page, "light");
      const name = page.locator('header a[href="#top"] span').first();
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth), `cut off at ${width} px`).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
    }
  });

  test("the skip link is the first tab stop and moves focus past the header", async ({ page }) => {
    await openPage(page, "light");
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
  });

  test("keyboard focus is visible", async ({ page }) => {
    await openPage(page, "light");
    for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
    const outline = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      return { tag: el.tagName, width: style.outlineWidth, style: style.outlineStyle };
    });
    expect(outline.style).toBe("solid");
    expect(outline.width).toBe("2px");
  });

  test("the hidden agent links are not tab stops", async ({ page }) => {
    await openPage(page, "light");
    const links = page.locator('[aria-hidden="true"][data-markdown-ignore] a');
    await expect(links).toHaveCount(2);
    for (const link of await links.all()) await expect(link).toHaveAttribute("tabindex", "-1");
  });
});

test.describe("layout", () => {
  test("nothing overflows horizontally", async ({ page }) => {
    for (const scheme of ["light", "dark"] as const) {
      await openPage(page, scheme);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
    }
  });

  test("shows the report still for the active theme only", async ({ page }) => {
    await openPage(page, "light");
    await expect(page.locator('img[src="images/tour-summary-light.png"]')).toBeVisible();
    await expect(page.locator('img[src="images/tour-summary-dark.png"]')).toBeHidden();
    await openPage(page, "dark");
    await expect(page.locator('img[src="images/tour-summary-dark.png"]')).toBeVisible();
    await expect(page.locator('img[src="images/tour-summary-light.png"]')).toBeHidden();
  });
});

test.describe("static output", () => {
  test("the page is complete without JavaScript", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Three scanners, or our own. One list of what to fix.");
    await expect(page.locator("#quick-start")).toContainText("name: Agent readiness");
    await expect(page.locator('script[type="application/ld+json"]')).toHaveCount(1);
    await context.close();
  });

  test("hydrates without console errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error" || m.type() === "warning") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await openPage(page, "dark");
    await page.getByRole("button", { name: "Switch to light theme" }).waitFor();
    expect(errors).toEqual([]);
  });

  test("serves the agent files", async ({ request }) => {
    for (const [path, needle] of [
      ["/llms.txt", "# Rollcall for Agent Readiness:"],
      ["/index.md", "# Rollcall for Agent Readiness:"],
      ["/robots.txt", "Content-Signal:"],
      ["/sitemap.xml", "<urlset"],
      ["/social.png", ""],
      ["/favicon.svg", "<svg"],
      ["/.well-known/ai-catalog.json", "/.well-known/agent-skills/add-agentic-rollcall/SKILL.md"],
      ["/.well-known/agent-skills/index.json", "sha256:"],
      ["/.well-known/agent-skills/add-agentic-rollcall/SKILL.md", "# Rollcall for Agent Readiness:"],
    ]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      if (needle) expect(await res.text()).toContain(needle);
    }
  });
});

test.describe("accessibility", () => {
  for (const scheme of ["light", "dark"] as const) {
    test(`has no axe violations, ${scheme}`, async ({ page }) => {
      await openPage(page, scheme);
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
      expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    });
  }
});

for (const slug of ["about", "contact", "privacy"]) {
  test.describe(`/${slug}/`, () => {
    test("hydrates without console errors, and fits the screen", async ({ page }) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error" || m.type() === "warning") errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(e.message));
      await openPage(page, "dark", `/${slug}/`);
      const heading = await page.getByRole("heading", { level: 1 }).textContent();
      // the theme button works only once React has attached
      await page.getByRole("button", { name: "Switch to light theme" }).click();
      await expect(page.locator("html")).not.toHaveClass(/dark/);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading ?? "");
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      expect(errors).toEqual([]);
    });

    test("is reached from the home page, and links back to a section of it", async ({ page, isMobile }) => {
      await openPage(page, "light");
      await page.locator(`footer a[href="/${slug}/"]`).click();
      await expect(page).toHaveURL(new RegExp(`/${slug}/$`));
      if (isMobile) return; // the section links are hidden on narrow screens
      await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Quick start" }).click();
      await expect(page).toHaveURL(/\/#quick-start$/);
      await expect(page.locator("#quick-start")).toBeInViewport();
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`has no axe violations, ${scheme}`, async ({ page }) => {
        await openPage(page, scheme, `/${slug}/`);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      });
    }
  });
}
