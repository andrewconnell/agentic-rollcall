// Checks the entries of the fix registry, catalog/fixes/<rule-id>.md.
// The format is in docs/catalog.md, "Fix entries".
import { load as yamlLoad } from 'js-yaml';

/** What a fix takes: pages, a static file, control of the responses, something that runs, or a choice by the owner. */
export const NEEDS: readonly string[] = ['content', 'files', 'headers', 'server', 'decision'];

const FIELDS: readonly string[] = ['rule', 'description', 'applies', 'needs'];
// "What we did here" is last, so that a tool can cut it off
const SECTIONS: readonly string[] = ['Fix', 'Check it worked', 'What we did here'];

/** The fields, or what is wrong with the YAML. */
function frontMatter(yaml: string): Record<string, unknown> | string {
  try {
    const data: unknown = yamlLoad(yaml);
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) return data as Record<string, unknown>;
    return 'the front matter must be a YAML mapping';
  } catch (err) {
    return `the front matter is not valid YAML: ${(err as Error).message.split('\n')[0]}`;
  }
}

/** The headings outside code blocks, each with whether any text follows it. */
function headings(body: string): Array<{ level: number; title: string; empty: boolean }> {
  const found: Array<{ level: number; title: string; empty: boolean }> = [];
  let fenced = false;
  for (const line of body.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^(#{1,2}) (.+)$/.exec(line);
    if (heading) found.push({ level: heading[1]!.length, title: heading[2]!.trim(), empty: true });
    else if (line.trim() && found.length > 0) found.at(-1)!.empty = false;
  }
  return found;
}

/** The problems of one entry, or an empty list. `titles` maps the id of each rule to its title. */
export function checkEntry(file: string, text: string, titles: ReadonlyMap<string, string>): string[] {
  const parts = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(text);
  if (!parts) return [`${file}: must start with front matter between --- lines`];
  const data = frontMatter(parts[1]!);
  if (typeof data === 'string') return [`${file}: ${data}`];

  const problems: string[] = [];
  const say = (problem: string) => problems.push(`${file}: ${problem}`);
  const missing = new Set(FIELDS.filter((field) => typeof data[field] !== 'string' || !data[field].trim()));
  for (const field of missing) say(`${field} must be a non-empty string`);
  for (const field of Object.keys(data)) if (!FIELDS.includes(field)) say(`unknown field ${field}`);
  if (!missing.has('needs') && !NEEDS.includes(data.needs as string)) say(`needs must be one of ${NEEDS.join(', ')}`);

  const all = headings(parts[2]!);
  if (!missing.has('rule')) {
    const rule = data.rule as string;
    const title = titles.get(rule);
    if (title === undefined) {
      say(`${rule} is not a rule in catalog/rules.json`);
    } else {
      if (file !== `${rule}.md`) say(`the file name must be ${rule}.md`);
      const top = all.filter((heading) => heading.level === 1).map((heading) => heading.title);
      if (top.length !== 1 || top[0] !== title || all[0]!.level !== 1) say(`the first heading, and the only # heading, must be the title of the rule, "${title}"`);
    }
  }

  const sections = all.filter((heading) => heading.level === 2);
  if (sections.map((section) => section.title).join('\n') !== SECTIONS.join('\n')) {
    say(`the ## sections must be ${SECTIONS.join(', ')}, in that order`);
  } else {
    for (const section of sections) if (section.empty) say(`${section.title} is empty`);
  }
  return problems;
}
