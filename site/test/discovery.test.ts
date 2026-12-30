import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { loadSite } from "../src/content/load.ts";
import { AI_CATALOG_PATH, renderAiCatalog, renderSkill, renderSkillsIndex, skillPath, SKILLS_INDEX_PATH } from "../src/generate/discovery.ts";
import { renderHead } from "../src/generate/head.ts";
import { contentCopy, realSite } from "./helpers.ts";

const site = realSite();
const URL_ = "https://agentic-rollcall.andrewconnell.com/";
const SKILL_URL = `${URL_}.well-known/agent-skills/add-agentic-rollcall/SKILL.md`;

describe("the skill", () => {
  it("is front matter and then the runbook, unchanged", () => {
    const [, front, body] = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(renderSkill(site)) ?? [];
    expect(parseYaml(front ?? "")).toEqual({ name: "add-agentic-rollcall", description: site.skill.description });
    expect(body).toBe(site.llms);
  });

  it("keeps a description that YAML would read as something else", () => {
    const description = 'Use when: a "scan" # is wanted';
    const front = /^---\n([\s\S]*?)\n---\n/.exec(renderSkill({ ...site, skill: { ...site.skill, description } }))?.[1];
    expect(parseYaml(front ?? "")).toMatchObject({ description });
  });

  const invalid: [string, string | RegExp, string, RegExp][] = [
    ["a name with capitals", "name: add-agentic-rollcall", "name: Add-Rollcall", /skill\.name/],
    ["a name with two hyphens in a row", "name: add-agentic-rollcall", "name: add--rollcall", /skill\.name/],
    ["a name over 64 characters", "name: add-agentic-rollcall", `name: ${"a".repeat(65)}`, /skill\.name/],
    ["a description over 1024 characters", /(skill:\n {2}name: .*\n {2}description: )>-\n(?: {4}.*\n)+/, `$1${"a".repeat(1025)}\n`, /skill\.description/],
    ["one sample query", /( {2}queries:\n {4}- .*\n)(?: {4}- .*\n)+/, "$1", /skill\.queries/],
  ];
  it.each(invalid)("rejects %s", (_, from, to, message) => {
    const copy = contentCopy();
    copy.edit("content/site.yml", from, to);
    expect(() => loadSite({ root: copy.root })).toThrow(message);
  });
});

describe("the skills index", () => {
  it("names the skill, with the digest of the bytes it is given", () => {
    const bytes = new TextEncoder().encode("the file as it was written: é\n");
    expect(JSON.parse(renderSkillsIndex(site, bytes))).toEqual({
      $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
      skills: [
        {
          name: "add-agentic-rollcall",
          type: "skill-md",
          description: site.skill.description,
          url: "/.well-known/agent-skills/add-agentic-rollcall/SKILL.md",
          digest: `sha256:${createHash("sha256").update(bytes).digest("hex")}`,
        },
      ],
    });
  });

  it("is where the discovery draft puts it", () => {
    expect(SKILLS_INDEX_PATH).toBe(".well-known/agent-skills/index.json");
    expect(skillPath("x")).toBe(".well-known/agent-skills/x/SKILL.md");
  });
});

describe("the AI catalog", () => {
  it("lists the skill and nothing else", () => {
    const catalog = JSON.parse(renderAiCatalog(site));
    expect(catalog).toEqual({
      specVersion: "0.9",
      host: { displayName: "Rollcall for Agent Readiness", identifier: "agentic-rollcall.andrewconnell.com", documentationUrl: `${URL_}llms.txt` },
      entries: [
        {
          identifier: "urn:air:agentic-rollcall.andrewconnell.com:add-agentic-rollcall:skill",
          displayName: "add-agentic-rollcall",
          type: "application/agent-skills+md",
          url: SKILL_URL,
          description: site.skill.description,
          representativeQueries: site.skill.queries,
        },
      ],
    });
  });

  it("is linked from the head of the page", () => {
    expect(AI_CATALOG_PATH).toBe(".well-known/ai-catalog.json");
    expect(renderHead(site)).toContain(`<link rel="ai-catalog" href="/.well-known/ai-catalog.json" type="application/ai-catalog+json" />`);
  });
});
