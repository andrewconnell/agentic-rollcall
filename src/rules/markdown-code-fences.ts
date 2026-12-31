import { copyCheck } from '../own/markdown-copy.ts';

export const markdownCodeFences = copyCheck('markdown-code-fences', ({ url, markdown }) => {
  const open = markdown.fences.filter((fence) => !fence.closed);
  const certain = open.find((fence) => !fence.doubtful);
  if (certain !== undefined) {
    return { status: 'fail', message: `${url} opens a code fence at line ${certain.line} and never closes it` };
  }
  return open.length > 0
    ? {
      status: 'warn',
      message: `${url} has an open fence at line ${open[0]!.line}, indented so far that it may be a code block`,
    }
    : { status: 'pass', message: `${url} leaves no code fence open; it has ${markdown.fences.length}` };
});
