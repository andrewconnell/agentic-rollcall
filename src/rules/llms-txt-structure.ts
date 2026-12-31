import type { Check, Finding } from '../own/check.ts';
import { proseLines } from '../own/markdown.ts';
import { readLlmsTxt } from './llms-txt.ts';

// `[text](address`, looked for without a pattern that can backtrack
function holdsLink(line: string): boolean {
  const open = line.indexOf('[');
  return open !== -1 && /\]\([^\s)]/.test(line.slice(open));
}

function judge(url: string, body: string): Finding {
  const lines = proseLines(body);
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
