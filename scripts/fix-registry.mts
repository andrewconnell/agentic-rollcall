// Checks the entries of the fix registry, catalog/fixes/<rule-id>.md.
// The format is in docs/catalog.md, "Fix entries".
import { load as yamlLoad } from 'js-yaml';
import { BLANK, INVISIBLE } from '../src/render/prompts.ts';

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
  nested: boolean;
  untitled: boolean;
  html: boolean;
  openCode: boolean;
  definition: boolean;
  titled: boolean;
  deepFence: boolean;
  fenceText: boolean;
  listFence: boolean;
  otherFence: boolean;
  unclosed: boolean;
}

// Text that a line of = or - under it would turn into a heading: not a
// blank line, a heading, a list item, a quote or another line of those
const isParagraph = (line: string) => line.trim() !== '' && !/^\s*(#|>|[-*+]\s|\d{1,9}[.)]\s|(=+|-+)\s*$)/.test(line);

// The markers of quotes and list items that a line starts with, and the
// indentation around them
const MARKERS = /^\s*(?:>\s*|(?:[-*+]|\d{1,9}[.)])\s+)*/;

// Whether a line of = or - makes a heading of the line before it. In a list
// item or a quote the text can stand after a marker; at the start of a line,
// a line of dashes under a list item is a rule and ends the list.
function underlines(line: string, before: string): boolean {
  const start = /^(\s*(?:>\s*)*)(?:=+|-+)\s*$/.exec(line)?.[1];
  if (start === undefined) return false;
  return isParagraph(start === '' ? before : before.replace(MARKERS, ''));
}

// A line of prose without its inline code and escaped characters. It keeps
// a run of backticks that no equal run on the line closes.
function withoutCode(line: string): string {
  return line.replace(/\\.|(`+)(?!`).*?(?<!`)\1(?!`)|(`+)/g, (_, __, unclosed?: string) => unclosed ?? '');
}

// A tag, a comment, a declaration or an instruction, but no <scheme:address>
const HTML = /<(?![a-z][a-z0-9+.-]+:)[a-z/!?]/i;

// The start of a link that does not close right after its address: one with a
// title, or one that goes on in the next line. An address can hold brackets.
const TITLED_LINK = /\]\((?!<?(?:[^\s()<>]|\([^\s()<>]*\))+>?\))/;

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
  let nested = false;
  let untitled = false;
  let html = false;
  let openCode = false;
  let definition = false;
  let titled = false;
  let deepFence = false;
  let fenceText = false;
  let listFence = false;
  let otherFence = false;
  for (const [index, line] of lines.entries()) {
    if (/^\s*````/.test(line) || (!fenced && /^\s*~~~/.test(line))) otherFence = true;
    // markdown reads such a line as code of its own, so it opens and closes nothing
    if (/^\s{4,}```/.test(line)) deepFence = true;
    // a fence after a list marker opens a block too
    const inList = fenced ? null : /^\s*(?:[-*+]|\d{1,9}[.)])\s+(```|~~~)/.exec(line);
    if (inList) listFence = true;
    // backticks with text after them open a block, but do not close one
    const fence = inList?.[1] === '```' || (fenced ? /^\s*```+\s*$/ : /^\s*```/).test(line);
    if (fence || fenced) code.add(index);
    if (fence && !fenced && !inList && !/^\s*`{3,}[\w+-]*\s*$/.test(line)) fenceText = true;
    if (fence) fenced = !fenced;
    const heading = code.has(index) ? null : /^(#{1,2}) (.+)$/.exec(line);
    if (!code.has(index)) {
      if (/^\s*#{3,6}(\s|$)/.test(line)) deeper = true;
      if (/^\s+#{1,2}(\s|$)/.test(line)) indented = true;
      if (/^#{1,2}\s*$/.test(line)) untitled = true;
      if (/^\s*[^\s#]/.test(line) && /^#{1,6}(\s|$)/.test(line.replace(MARKERS, ''))) nested = true;
      if (!code.has(index - 1) && underlines(line, lines[index - 1] ?? '')) underlined = true;
      const prose = withoutCode(line);
      if (HTML.test(prose)) html = true;
      if (prose.includes('`')) openCode = true;
      if (prose.includes(']:')) definition = true;
      if (TITLED_LINK.test(prose)) titled = true;
    }
    if (heading) headings.push({ level: heading[1]!.length, title: heading[2]!.trim(), line: index, empty: true });
    else if (line.trim() && headings.length > 0) headings.at(-1)!.empty = false;
  }
  return { lines, headings, code, deeper, indented, underlined, nested, untitled, html, openCode, definition, titled, deepFence, fenceText, listFence, otherFence, unclosed: fenced };
}

const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/;
// every reader of an entry reads it through this, so CRLF line ends change nothing
const unixLines = (text: string) => text.replaceAll('\r\n', '\n');
const frontAndBody = (text: string) => FRONT_MATTER.exec(unixLines(text));

// Private use, unassigned and noncharacter code points: what they show, if
// anything, depends on the font.
const MEANINGLESS = /[\p{Co}\p{Cn}]/gu;
const hiddenIn = (text: string) => [BLANK, INVISIBLE, MEANINGLESS]
  .flatMap((kind) => text.match(kind) ?? []).find((character) => character !== ' ');

// A character by its number, and the names that HTML has for hidden ones.
// HTML reads some without the semicolon.
const ENTITY = new RegExp('&(?:#x([0-9a-f]+);?|#([0-9]+);?|(?:nbsp|shy)(?![\\w=]);?|(?:'
  + 'zwn?j|lrm|rlm|ZeroWidthSpace|NoBreak|NonBreakingSpace|Tab|NewLine|e[mn]sp|emsp1[34]|numsp|puncsp|thinsp|hairsp|'
  + '(?:Negative)?(?:VeryThin|Thin|Medium|Thick)Space|ApplyFunction|af|InvisibleTimes|it|InvisibleComma|ic);)', 'gi');

function hidesBehind(hex: string | undefined, decimal: string | undefined): boolean {
  if (hex === undefined && decimal === undefined) return true;   // a name
  const code = hex === undefined ? Number(decimal) : Number.parseInt(hex, 16);
  return code > 0x10FFFF || hiddenIn(String.fromCodePoint(code)) !== undefined;
}

// The first character that a reviewer cannot see, or cannot tell from a
// space or a line end: what a prompt removes from the text of a site, and
// more, because an entry has no use for it.
function hiddenCharacter(text: string): string | null {
  for (const [index, line] of unixLines(text).split('\n').entries()) {
    const entity = [...line.matchAll(ENTITY)].find(([, hex, decimal]) => hidesBehind(hex, decimal));
    if (entity) return `the entity ${entity[0]} on line ${index + 1} is not allowed, because its character is hidden`;
    const found = hiddenIn(line);
    if (found !== undefined) return `the hidden character U+${found.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')} on line ${index + 1} is not allowed`;
  }
  return null;
}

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
  const prose = withoutCode(line);
  // [text](target) and <scheme:target>; checkEntry turns [label]: target away
  const forms = [/\]\(\s*<?([^)\s>]*)/g, /<([a-z][a-z0-9+.-]+:[^>\s]*)>/gi];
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
  const hidden = hiddenCharacter(text);
  if (hidden !== null) say(hidden);
  const missing = new Set(FIELDS.filter((field) => typeof data[field] !== 'string' || !data[field].trim()));
  for (const field of missing) say(`${field} must be a non-empty string`);
  for (const field of Object.keys(data)) if (!FIELDS.includes(field)) say(`unknown field ${field}`);
  if (!missing.has('needs') && !NEEDS.includes(data.needs as string)) say(`needs must be one of ${NEEDS.join(', ')}`);

  const read = walk(parts[2]!);
  const all = read.headings;
  if (read.deeper) say('a heading of level 3 or deeper is not allowed');
  if (read.indented) say('a heading must not be indented');
  if (read.underlined) say('a heading must start with #, not be underlined with = or -');
  if (read.nested) say('a heading must not be in a quote or a list item');
  if (read.untitled) say('a heading must have text');
  if (read.html) say('HTML is only allowed in code');
  if (read.openCode) say('inline code must close on the line where it opens');
  if (read.definition) say('a link definition is not allowed: write the address in the link');
  if (read.titled) say('a link must close right after its address, without a title');
  if (read.deepFence) say('a fence must be indented by fewer than four spaces');
  if (read.fenceText) say('an opening fence can have only one word after it, the language');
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
