// Checks the entries of the fix registry, catalog/fixes/<rule-id>.md.
// The format is in docs/catalog.md, "Fix entries".
import { load as yamlLoad } from 'js-yaml';

/** What a fix takes: pages, a static file, control of the responses, something that runs, or a choice by the owner. */
export const NEEDS: readonly string[] = ['content', 'files', 'headers', 'server', 'decision'];

const FIELDS: readonly string[] = ['rule', 'description', 'applies', 'needs'];
// "What we did here" is last, so that a tool can cut it off
const SECTIONS: readonly string[] = ['Fix', 'Check it worked', 'What we did here'];
/** Characters of Fix and Check it worked together: both go into the bundles and into prompts. */
export const PARTS_CAP = 3000;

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

interface Heading {
  level: number;
  title: string;
  /** Its line in the body, counted from 0. */
  line: number;
  empty: boolean;
}

interface Walk {
  lines: string[];
  /** The # and ## headings outside code blocks. */
  headings: Heading[];
  /** The numbers of the lines that are in a code block, its fences included. */
  code: Set<number>;
  deeper: boolean;
  indented: boolean;
  underlined: boolean;
  listFence: boolean;
  otherFence: boolean;
  unclosed: boolean;
}

// Text that a line of = or - under it would turn into a heading: not a
// blank line, a heading, a list item, a quote or another line of those
const isParagraph = (line: string) => line.trim() !== '' && !/^\s*(#|>|[-*+]\s|\d{1,9}[.)]\s|(=+|-+)\s*$)/.test(line);

// The one reading of an entry's markdown. It knows fences of three
// backticks, and checkEntry turns every other kind away.
function walk(body: string): Walk {
  const lines = body.split('\n');
  const headings: Heading[] = [];
  const code = new Set<number>();
  let fenced = false;
  let deeper = false;
  let indented = false;
  let underlined = false;
  let listFence = false;
  let otherFence = false;
  for (const [index, line] of lines.entries()) {
    if (/^\s*````/.test(line) || (!fenced && /^\s*~~~/.test(line))) otherFence = true;
    // a fence after a list marker opens a block too
    const inList = fenced ? null : /^\s*(?:[-*+]|\d{1,9}[.)])\s+(```|~~~)/.exec(line);
    if (inList) listFence = true;
    // backticks with text after them open a block, but do not close one
    const fence = inList?.[1] === '```' || (fenced ? /^\s*```+\s*$/ : /^\s*```/).test(line);
    if (fence || fenced) code.add(index);
    if (fence) fenced = !fenced;
    const heading = code.has(index) ? null : /^(#{1,2}) (.+)$/.exec(line);
    if (!code.has(index)) {
      if (/^ {0,3}#{3,6}(\s|$)/.test(line)) deeper = true;
      if (/^ {1,3}#{1,2}(\s|$)/.test(line)) indented = true;
      if (/^ {0,3}(=+|-+)\s*$/.test(line) && !code.has(index - 1) && isParagraph(lines[index - 1] ?? '')) underlined = true;
    }
    if (heading) headings.push({ level: heading[1]!.length, title: heading[2]!.trim(), line: index, empty: true });
    else if (line.trim() && headings.length > 0) headings.at(-1)!.empty = false;
  }
  return { lines, headings, code, deeper, indented, underlined, listFence, otherFence, unclosed: fenced };
}

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
// every reader of an entry goes through here, so CRLF line ends change nothing
const frontAndBody = (text: string) => FRONT_MATTER.exec(text.replaceAll('\r\n', '\n'));

// Of a body whose ## sections are SECTIONS. The numbers are those of the
// lines of the two parts, the heading between them left out.
function partLines({ lines, headings }: Walk): { fix: number[]; check: number[] } {
  const [fix, check, rest] = headings.filter((heading) => heading.level === 2);
  const between = (from: Heading, to: Heading) => lines.slice(from.line + 1, to.line).map((_, i) => from.line + 1 + i);
  return { fix: between(fix!, check!), check: between(check!, rest!) };
}

const join = ({ lines }: Walk, numbers: number[]) => numbers.map((number) => lines[number]).join('\n').trim();

/** The two parts of a valid entry that are about somebody else's site. */
export function entryParts(text: string): { fix: string; check: string } {
  const read = walk(frontAndBody(text)![2]!);
  const { fix, check } = partLines(read);
  return { fix: join(read, fix), check: join(read, check) };
}

/** The targets of the links in one line of markdown, what is inside backticks left out. */
function linkTargets(line: string): string[] {
  const prose = line.replace(/`[^`]*`/g, '');
  // [text](target), <scheme:target> and [label]: target
  const forms = [/\]\(\s*<?([^)\s>]*)/g, /<([a-z][a-z0-9+.-]+:[^>\s]*)>/gi, /^\s*\[[^\]]+\]:\s*<?([^\s>]+)/g];
  return forms.flatMap((form) => [...prose.matchAll(form)].map((match) => match[1]!));
}

// Fix and Check it worked are read away from this repository, about
// somebody else's site
function partProblems(read: Walk): string[] {
  const { fix, check } = partLines(read);
  const problems: string[] = [];
  const texts = [join(read, fix), join(read, check)];
  const prose = [...fix, ...check].filter((number) => !read.code.has(number));
  if (prose.flatMap((number) => linkTargets(read.lines[number]!)).some((target) => !target.startsWith('https://'))) {
    problems.push('a link in Fix or Check it worked must start with https://');
  }
  if (texts.some((text) => /agentic-rollcall/i.test(text))) problems.push('Fix and Check it worked must not say agentic-rollcall');
  if (texts[0]!.length + texts[1]!.length > PARTS_CAP) {
    problems.push(`Fix and Check it worked together must be at most ${PARTS_CAP} characters`);
  }
  return problems;
}

/** The problems of one entry, or an empty list. `titles` maps the id of each rule to its title. */
export function checkEntry(file: string, text: string, titles: ReadonlyMap<string, string>): string[] {
  const parts = frontAndBody(text);
  if (!parts) return [`${file}: must start with front matter between --- lines`];
  const data = frontMatter(parts[1]!);
  if (typeof data === 'string') return [`${file}: ${data}`];

  const problems: string[] = [];
  const say = (problem: string) => problems.push(`${file}: ${problem}`);
  const missing = new Set(FIELDS.filter((field) => typeof data[field] !== 'string' || !data[field].trim()));
  for (const field of missing) say(`${field} must be a non-empty string`);
  for (const field of Object.keys(data)) if (!FIELDS.includes(field)) say(`unknown field ${field}`);
  if (!missing.has('needs') && !NEEDS.includes(data.needs as string)) say(`needs must be one of ${NEEDS.join(', ')}`);

  const read = walk(parts[2]!);
  const all = read.headings;
  if (read.deeper) say('a heading of level 3 or deeper is not allowed');
  if (read.indented) say('a heading must not be indented');
  if (read.underlined) say('a heading must start with #, not be underlined with = or -');
  if (read.listFence) say('a code block must not start on the line of a list marker');
  if (read.otherFence && !read.listFence) say('a code block must be fenced with three backticks');
  if (read.unclosed) say('a code block is not closed');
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
    for (const problem of partProblems(read)) say(problem);
  }
  return problems;
}
