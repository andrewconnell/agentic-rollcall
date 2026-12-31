// The small, strict Markdown shapes the section files under
// content/sections/ and content/pages/ use. This is not a general Markdown parser: each
// section file is YAML front matter plus one of two body shapes, and
// anything else is a content error with the file and line in it.
//
//   blocks: `## Title {icon=name}` headings, each followed by one
//           paragraph (Two ways to scan, How it works, Features)
//   steps:  `1. ` list items, each one paragraph plus an optional
//           fenced code block indented under it (Quick start)
//   page:   `## ` headings, paragraphs and `- ` lists (content/pages/)
import { parse as parseYaml } from "yaml";
import type { PageBlock } from "./types.ts";

export class ContentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ContentError";
  }
}

export interface FrontMatter {
  data: unknown;
  body: string;
  /** 1-based line of the body's first line in the file. */
  bodyLine: number;
}

/** Splits `---` YAML front matter from the body. The front matter is required. */
export function parseFrontMatter(text: string, file: string): FrontMatter {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== "---") throw new ContentError(`${file}: must start with a --- front matter line`);
  const end = lines.indexOf("---", 1);
  if (end === -1) throw new ContentError(`${file}: front matter has no closing --- line`);
  let data: unknown;
  try {
    data = parseYaml(lines.slice(1, end).join("\n"));
  } catch (err) {
    throw new ContentError(`${file}: front matter is not valid YAML: ${(err as Error).message}`);
  }
  return { data, body: lines.slice(end + 1).join("\n"), bodyLine: end + 2 };
}

/** Joins a paragraph's lines into one line of inline Markdown. */
function paragraph(lines: string[]): string {
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .join(" ");
}

export interface Block {
  title: string;
  /** Attributes from a trailing `{key=value ...}` on the heading. */
  attrs: Record<string, string>;
  text: string;
}

const HEADING = /^## +(.+?)(?: +\{([^}]*)\})? *$/;

function parseAttrs(raw: string | undefined, where: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (!raw) return attrs;
  for (const pair of raw.trim().split(/\s+/)) {
    const match = /^([a-z][a-z0-9-]*)=(\S+)$/.exec(pair);
    if (!match) throw new ContentError(`${where}: heading attribute "${pair}" must be key=value`);
    attrs[match[1] as string] = match[2] as string;
  }
  return attrs;
}

/** `## Title` blocks, each with exactly one paragraph of text. */
export function parseBlocks(body: string, file: string, firstLine = 1): Block[] {
  const blocks: Block[] = [];
  let current: { title: string; attrs: Record<string, string>; lines: string[]; line: number } | null = null;
  const finish = () => {
    if (!current) return;
    const text = paragraph(current.lines);
    if (!text) throw new ContentError(`${file}:${current.line}: "${current.title}" has no text under it`);
    blocks.push({ title: current.title, attrs: current.attrs, text });
  };
  body.split("\n").forEach((line, i) => {
    const where = `${file}:${firstLine + i}`;
    const heading = HEADING.exec(line);
    if (heading) {
      finish();
      current = { title: (heading[1] as string).trim(), attrs: parseAttrs(heading[2], where), lines: [], line: firstLine + i };
      return;
    }
    if (!line.trim()) {
      if (current && current.lines.some((l) => l.trim())) current.lines.push("");
      return;
    }
    if (/^#/.test(line)) throw new ContentError(`${where}: only ## headings are allowed here`);
    if (!current) throw new ContentError(`${where}: text before the first ## heading`);
    if (current.lines.includes("")) throw new ContentError(`${where}: "${current.title}" may hold one paragraph only`);
    current.lines.push(line);
  });
  finish();
  if (blocks.length === 0) throw new ContentError(`${file}: has no ## headings`);
  return blocks;
}

export interface Step {
  text: string;
  code?: { value: string; language?: string };
}

const ITEM = /^1\. +(.*)$/;
const FENCE = /^```([A-Za-z0-9_+-]*)\s*$/;

/**
 * `1. ` list items. Continuation lines are indented four spaces; a fenced
 * code block inside an item is kept verbatim (minus that indent) and must
 * come after the item's paragraph.
 */
export function parseSteps(body: string, file: string, firstLine = 1): Step[] {
  interface Raw {
    line: number;
    lines: string[];
  }
  const items: Raw[] = [];
  body.split("\n").forEach((line, i) => {
    const where = `${file}:${firstLine + i}`;
    const item = ITEM.exec(line);
    if (item) {
      items.push({ line: firstLine + i, lines: [item[1] as string] });
      return;
    }
    const last = items[items.length - 1];
    if (!line.trim()) {
      last?.lines.push("");
      return;
    }
    if (/^\d+\. /.test(line)) throw new ContentError(`${where}: number every list item "1." (MARKDOWN.md)`);
    if (!last) throw new ContentError(`${where}: text before the first "1. " list item`);
    if (!line.startsWith("    ")) throw new ContentError(`${where}: indent text under a list item by four spaces`);
    last.lines.push(line.slice(4));
  });

  if (items.length === 0) throw new ContentError(`${file}: has no "1. " list items`);
  return items.map((raw) => {
    const where = `${file}:${raw.line}`;
    const fenceAt = raw.lines.findIndex((l) => FENCE.test(l));
    const textLines = fenceAt === -1 ? raw.lines : raw.lines.slice(0, fenceAt);
    if (textLines.some((l, i) => !l.trim() && textLines.slice(i).some((r) => r.trim()))) {
      throw new ContentError(`${where}: a step may hold one paragraph, then an optional code block`);
    }
    const text = paragraph(textLines);
    if (!text) throw new ContentError(`${where}: list item has no text`);
    if (fenceAt === -1) return { text };

    const open = FENCE.exec(raw.lines[fenceAt] as string) as RegExpExecArray;
    const closeAt = raw.lines.findIndex((l, i) => i > fenceAt && l.trim() === "```");
    if (closeAt === -1) throw new ContentError(`${where}: code block is not closed`);
    if (raw.lines.slice(closeAt + 1).some((l) => l.trim())) {
      throw new ContentError(`${where}: nothing may follow the code block in a step`);
    }
    const value = raw.lines.slice(fenceAt + 1, closeAt).join("\n");
    if (!value.trim()) throw new ContentError(`${where}: code block is empty`);
    const language = open[1];
    return { text, code: language ? { value, language } : { value } };
  });
}

/** What a page cannot render, in a line's inline text: the InlineText subset has only `code`, **bold** and [label](url). */
function unsupportedInline(text: string): boolean {
  const TOKEN = /`[^`]+`|\*\*([^*]+)\*\*|\[[^\]]+\]\([^)\s]+\)/g;
  if ([...text.matchAll(TOKEN)].some((m) => m[1] !== undefined && /`|\]\(/.test(m[1]))) return true;
  const rest = text.replace(TOKEN, "x");
  return /<[a-z!/]/i.test(rest) || /\[[^\]]+\]\s?[[(]/.test(rest) || /(?:^|[\s(])([*_])(?=\S)[^*_]*[^\s*_]\1(?![\w*])/.test(rest);
}

/** A page of prose: `## ` headings, paragraphs and `- ` lists. Lines of one paragraph or item are joined. */
export function parsePage(body: string, file: string, firstLine = 1): PageBlock[] {
  const blocks: PageBlock[] = [];
  const texts: { where: string; text: string }[] = []; // each paragraph and item, with its first line
  let open = false; // whether the next line can continue the last block
  body.split("\n").forEach((line, i) => {
    const where = `${file}:${firstLine + i}`;
    const last = blocks.at(-1);
    if (!line.trim()) {
      open = false;
      return;
    }
    if (/^#/.test(line)) {
      const heading = /^## +(.+?) *$/.exec(line);
      if (!heading) throw new ContentError(`${where}: only ## headings are allowed here`);
      if (/`|\]\(|\*\*/.test(line)) throw new ContentError(`${where}: a heading is plain text`);
      blocks.push({ kind: "heading", text: heading[1] as string });
      open = false;
      return;
    }
    if (/^\s*```/.test(line)) throw new ContentError(`${where}: a page takes no code block`);
    if (/^\s*(?:\d+[.)]|[*+]) /.test(line)) throw new ContentError(`${where}: write every list item with "- "`);
    if (/^\s+- /.test(line)) throw new ContentError(`${where}: a list cannot be nested`);
    if (/^\s*(?:[<>|]|(?:---+|\*\*\*+|___+)\s*$)/.test(line)) throw new ContentError(`${where}: comments, HTML, quotes, tables and rules are not supported`);
    const continues = open && !line.startsWith("- ");
    if (continues) (texts.at(-1) as { text: string }).text += ` ${line.trim()}`;
    else texts.push({ where, text: line.trim() });
    if (line.startsWith("- ")) {
      const item = line.slice(2).trim();
      if (open && last?.kind === "list") last.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else if (open && last?.kind === "list") {
      last.items.push(`${last.items.pop()} ${line.trim()}`);
    } else if (open && last?.kind === "paragraph") {
      last.text += ` ${line.trim()}`;
    } else {
      blocks.push({ kind: "paragraph", text: line.trim() });
    }
    open = true;
  });
  for (const { where, text } of texts) {
    if (unsupportedInline(text)) throw new ContentError(`${where}: only \`code\`, **bold** and [label](url) work here; other inline Markdown is not supported`);
  }
  if (!blocks.some((block) => block.kind !== "heading")) throw new ContentError(`${file}: has no text`);
  return blocks;
}
