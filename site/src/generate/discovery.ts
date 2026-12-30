// The files under /.well-known/ that tell an agent what this site offers:
// one Agent Skill, the index that lists it (agent-skills discovery draft,
// v0.2.0) and the AI catalog (ai-catalog.io, v0.9) that points to it. The
// skill is the llms.txt runbook under front matter, so the two cannot
// drift. Runs in Node only.
import { createHash } from "node:crypto";
import type { SiteData } from "../content/types.ts";
import { AI_CATALOG_PATH, LLMS_PATH } from "./head.ts";
import { absolute } from "./urls.ts";

export { AI_CATALOG_PATH };
export const SKILLS_INDEX_PATH = ".well-known/agent-skills/index.json";

export function skillPath(name: string): string {
  return `.well-known/agent-skills/${name}/SKILL.md`;
}

/** SKILL.md. JSON strings are YAML too, so no description can break the front matter. */
export function renderSkill({ skill, llms }: SiteData): string {
  return `---\nname: ${skill.name}\ndescription: ${JSON.stringify(skill.description)}\n---\n\n${llms}`;
}

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** The skills index. `file` is SKILL.md as it was written, which is what the digest is about. */
export function renderSkillsIndex({ skill }: SiteData, file: Uint8Array): string {
  return json({
    $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
    skills: [
      {
        name: skill.name,
        type: "skill-md",
        description: skill.description,
        url: `/${skillPath(skill.name)}`,
        digest: `sha256:${createHash("sha256").update(file).digest("hex")}`,
      },
    ],
  });
}

export function renderAiCatalog({ content, meta, skill }: SiteData): string {
  const { hostname } = new URL(meta.url);
  return json({
    specVersion: "0.9",
    host: { displayName: content.product.name, identifier: hostname, documentationUrl: absolute(meta.url, LLMS_PATH) },
    entries: [
      {
        identifier: `urn:air:${hostname}:${skill.name}:skill`,
        displayName: skill.name,
        type: "application/agent-skills+md",
        url: absolute(meta.url, skillPath(skill.name)),
        description: skill.description,
        representativeQueries: skill.queries,
      },
    ],
  });
}
