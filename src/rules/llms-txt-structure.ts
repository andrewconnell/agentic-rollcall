import type { Check, Finding } from '../own/check.ts';
import { readLlmsTxt } from './llms-txt.ts';

// `[text](address`, looked for without a pattern that can backtrack
function holdsLink(line: string): boolean {
  const open = line.indexOf('[');
  return open !== -1 && /\]\([^\s)]/.test(line.slice(open));
}

// the lines with text, those of fenced code left out
function prose(body: string): string[] {
  const lines: string[] = [];
  let fence: string | null = null;
  for (const line of body.split('\n')) {
    const text = line.trim();
    const marker = /^(```|~~~)/.exec(text)?.[1];
    if (fence !== null) {
      if (marker === fence) fence = null;
    } else if (marker !== undefined) {
      fence = marker;
    } else if (text !== '') {
      lines.push(text);
    }
  }
  return lines;
}

function judge(url: string, body: string): Finding {
  const lines = prose(body);
  const titles = lines.filter((line) => line.startsWith('# ')).length;
  if (titles !== 1) {
    const found = titles === 0 ? 'no "# " heading' : `${titles} "# " headings`;
    return { status: 'fail', message: `${url} has ${found}` };
  }
  let section = false;
  let summary = false;
  let links = false;
  for (const line of lines) {
    if (line.startsWith('## ')) section = true;
    else if (!section) summary ||= line.startsWith('>');
    else links ||= holdsLink(line);
  }
  const faults = [
    ...(lines[0]!.startsWith('# ') ? [] : ['does not start with its "# " title']),
    ...(summary ? [] : ['has no "> " summary before its first section']),
    ...(links ? [] : ['has no "## " section with a link']),
  ];
  return faults.length === 0
    ? { status: 'pass', message: `${url} has a title, a summary and a section of links` }
    : { status: 'warn', message: `${url} ${faults.join(' and ')}` };
}

export const llmsTxtStructure: Check = {
  rule: 'llms-txt-structure',
  judges: 'site',
  async run(ctx) {
    const { url, body, why } = await readLlmsTxt(ctx);
    return why === null ? judge(url, body) : { status: 'skip', message: `no llms.txt to read: ${url} ${why}` };
  },
};
