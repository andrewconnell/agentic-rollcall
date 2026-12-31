// Agentic Rollcall-specific: the site's claims checked against the
// repository it ships from, so the site cannot drift from the README, the
// action or the example workflow.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { loadSite } from "../src/content/load.ts";
import { SITE_ROOT } from "./helpers.ts";

const repo = (rel: string) => readFileSync(join(SITE_ROOT, "..", rel), "utf8");
const readme = repo("README.md");
const pkg = JSON.parse(repo("package.json")) as { name: string; version: string; license: string; engines: { node: string } };
const action = parseYaml(repo("action.yml")) as { name: string; inputs: Record<string, unknown> };
// analytics on, so the privacy note is checked too
const { content, llms, meta } = loadSite({ root: SITE_ROOT, analytics: { on: true, ids: { AHREFS_ANALYTICS_ID: "test-ahrefs-key" } } });
const all = JSON.stringify(content) + JSON.stringify(meta) + llms;
const repoUrl = content.product.repoUrl;

interface Step {
  uses?: string;
  with?: Record<string, unknown>;
}
interface Workflow {
  jobs: { scan: { steps: Step[] } };
}

const ACTION = "andrewconnell/agentic-rollcall@";
const quickStart = content.quickStart?.steps ?? [];
const quickText = quickStart.map((s) => s.text).join("\n");
const quickYaml = quickStart.flatMap((s) => (s.code ? [s.code.value] : [])).find((c) => c.startsWith("name:")) ?? "";
const llmsYaml = llms.match(/^```yaml\n(name:[\s\S]*?)^```$/m)?.[1] ?? "";
const scanStep = (yaml: string) => (parseYaml(yaml) as Workflow).jobs.scan.steps.find((s) => s.uses?.startsWith(ACTION));

/** A workflow with the two things a copy may change filled in: the release and the URLs. */
function normalized(yaml: string): unknown {
  const workflow = parseYaml(yaml) as Workflow;
  const step = workflow.jobs.scan.steps.find((s) => s.uses?.startsWith(ACTION));
  if (!step) throw new Error("no step uses the action");
  step.uses = ACTION;
  step.with = { ...step.with, urls: "URLS" };
  return workflow;
}

const urlSection = readme.split(/^## /m).find((s) => s.startsWith("Where your URLs are sent")) ?? "";

describe("the site agrees with the repository", () => {
  it("has the action's name", () => {
    expect(content.product.name).toBe(action.name);
  });

  it("shows the example workflow, in the quick start and the runbook", () => {
    const example = normalized(repo("examples/weekly-scan.yml"));
    expect(normalized(quickYaml)).toEqual(example);
    expect(normalized(llmsYaml)).toEqual(example);
  });

  it("uses only inputs the action has", () => {
    for (const yaml of [quickYaml, llmsYaml]) for (const name of Object.keys(scanStep(yaml)?.with ?? {})) expect(action.inputs).toHaveProperty(name);
    for (const name of ["fail-on", "accept-file", "scanners", "profile"]) expect(action.inputs).toHaveProperty(name);
  });

  it("names the current release in every uses: line", () => {
    const line = `${ACTION}v${pkg.version}`;
    expect(content.hero.workflowLine).toBe(`uses: ${line}`);
    expect(scanStep(quickYaml)?.uses).toBe(line);
    expect(llms).toContain(`uses: ${ACTION}<release-sha> # v${pkg.version}`);
    expect(quickText).toContain("commit SHA");
  });

  it("names every host that receives a URL, as the README does", () => {
    for (const host of ["isitagentready.com", "isagentready.com"]) for (const text of [urlSection, quickStart[0]?.text, llms]) expect(text).toContain(`\`${host}\``);
  });

  it("warns that a scan can list the site in public", () => {
    for (const text of [urlSection, quickStart[0]?.text, llms]) expect(text).toMatch(/public rankings/);
  });

  it("says how to keep a scan local", () => {
    for (const text of [urlSection, quickStart[0]?.text, llms]) for (const id of ["afdocs", "rollcall"]) expect(text).toContain(`\`scanners: ${id}\``);
  });

  it("describes both modes, with the default first", () => {
    const [three, own] = content.modes?.items ?? [];
    for (const name of ["isitagentready.com", "isagentready.com", "afdocs"]) expect(three?.text).toContain(`\`${name}\``);
    expect(own?.text).toContain("`scanners: rollcall`");
    expect(content.product.tagline).toMatch(/^Three scanners, or our own\./);
  });

  it("names the profiles of the README wherever it lists them", () => {
    const profiles = [...(readme.match(/^A profile is a kind of site: (.+?)\. /m)?.[1] ?? "").matchAll(/`(\w+)`/g)].map((m) => m[1] as string);
    expect(profiles.length).toBeGreaterThan(3);
    for (const text of [content.modes?.items[1]?.text, JSON.stringify(content.features), llms]) for (const profile of profiles) expect(text).toContain(profile);
  });

  it("names everything the analytics collect in the privacy note", () => {
    const note = content.analytics?.privacyNote ?? "";
    for (const item of ["visits", "clicks", "errors", "session recordings"]) expect(note).toContain(item);
  });

  it("names the Marketplace listing of the action's name, as the README does", () => {
    const listing = `https://github.com/marketplace/actions/${action.name.toLowerCase().replaceAll(" ", "-")}`;
    expect(meta.software.marketplaceUrl).toBe(listing);
    expect(readme).toContain(`(${listing})`);
  });

  it("names the npm package that package.json publishes, as the README does", () => {
    expect(meta.software.npmUrl).toBe(`https://www.npmjs.com/package/${pkg.name}`);
    const node = pkg.engines.node.replace(">=", "").replace(/\.0$/, "");
    for (const text of [readme, content.quickStart?.intro]) {
      expect(text).toContain(`npx ${pkg.name} scan `);
      expect(text).toContain(`Node.js ${node} or later`);
    }
    for (const [, name] of `${all}\n${llms}\n${readme}`.matchAll(/\bnpx (\S+)/g)) expect(name).toBe(pkg.name);
  });

  it("gives no count of checks or rules", () => {
    expect(all).not.toMatch(/\b\d+\+? (?:checks|rules)\b/i);
  });

  it("links only files that exist in the repository", () => {
    const base = `${repoUrl}/blob/main/`;
    const files = [...all.matchAll(new RegExp(`${base.replace(/[./]/g, "\\$&")}([\\w./-]+?)(?=[)#"\\s])`, "g"))].map((m) => m[1] as string);
    expect(files.length).toBeGreaterThan(3);
    for (const file of new Set(files)) expect(() => repo(file), file).not.toThrow();
  });

  it("links README anchors that exist", () => {
    const anchors = [...all.matchAll(/andrewconnell\/agentic-rollcall#([\w-]+)/g)].map((m) => m[1]);
    expect(anchors.length).toBeGreaterThan(3);
    const headings = new Set([...readme.matchAll(/^#+ (.+)$/gm)].map((m) => (m[1] as string).toLowerCase().replace(/[^\w\s-]/g, "").replace(/\s+/g, "-")));
    headings.add("readme");
    for (const anchor of anchors) expect(headings, anchor).toContain(anchor);
  });

  it("links the repo, the runbook and the text pages in the footer", () => {
    expect(content.footer.links).toEqual([
      `${action.name} on [GitHub](${repoUrl})`,
      `[Setup guide](${repoUrl}#quick-start)`,
      "[Agent runbook: llms.txt](llms.txt)",
      "[About](about/)",
      "[Contact](contact/)",
      "[Privacy](privacy/)",
      `[Security policy](${repoUrl}/blob/main/SECURITY.md)`,
      `[License](${repoUrl}/blob/main/LICENSE)`,
    ]);
  });

  it("shows the license the package declares", () => {
    expect(content.footer.license).toBe(pkg.license);
  });
});

describe("llms.txt", () => {
  it("follows the llmstxt.org shape: a title, a summary, then links", () => {
    const lines = llms.split("\n");
    expect(lines[0]).toMatch(/^# Rollcall for Agent Readiness: /);
    expect(lines[2]).toMatch(/^> /);
  });

  it("uses only absolute https links", () => {
    for (const [, href] of llms.matchAll(/\]\(([^)]+)\)/g)) expect(href).toMatch(/^https:\/\//);
  });

  it("points back at the site through its markdown copy", () => {
    expect(llms).toContain(`(${meta.url}index.md)`);
  });

  it("gets the human's consent before a URL can leave", () => {
    const scope = llms.indexOf("## Agree on scope");
    expect(scope).toBeGreaterThan(-1);
    expect(scope).toBeLessThan(llms.indexOf("```"));
    expect(llms).toContain("Stop if the human accepts neither.");
    expect(llms).toMatch(/Do not do any of these without separate, explicit approval: merge a pull request/);
  });

  it("stops when a GitHub runner cannot reach the site, which a scan would report as failures", () => {
    expect(llms).toMatch(/If a GitHub-hosted runner cannot reach the site, stop/);
  });

  it("says that afdocs does not scan the urls list, as the README does", () => {
    expect(readme).toContain("afdocs does not scan the `urls` list");
    expect(llms).toContain("afdocs does not scan the `urls` list");
    expect(llms).toContain(`(${repoUrl}#choose-the-pages-afdocs-reads)`);
  });

  it("branches from the remote default branch, not from the human's current work", () => {
    expect(llms).toContain("git fetch origin");
    expect(llms).not.toMatch(/git switch -c \S+$/m);
  });

  it("does not overwrite a workflow that is already there", () => {
    expect(llms).toContain("If that file already exists, use another name");
  });

  it("is what the agent prompt points at", () => {
    expect(content.agent?.prompt).toContain(`${meta.url}llms.txt`);
  });
});
