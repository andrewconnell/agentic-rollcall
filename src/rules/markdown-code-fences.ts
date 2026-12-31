import { copyCheck } from '../own/markdown-copy.ts';

export const markdownCodeFences = copyCheck('markdown-code-fences', ({ url, markdown }) => {
  const open = markdown.fences.filter((fence) => !fence.closed);
  const certain = open.find((fence) => !fence.doubtful && !fence.listed);
  if (certain !== undefined) {
    return { status: 'fail', message: `${url} opens a code fence at line ${certain.line} and never closes it` };
  }
  const [first] = open;
  if (first === undefined) {
    return { status: 'pass', message: `${url} leaves no code fence open; it has ${markdown.fences.length}` };
  }
  return {
    status: 'warn',
    message: first.listed
      ? `${url} opens a code fence at line ${first.line} in a list item and does not close it there`
      : `${url} has an open fence at line ${first.line}, indented so far that it may be a code block`,
  };
});
