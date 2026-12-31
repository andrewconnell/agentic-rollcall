import { copyCheck } from '../own/markdown-copy.ts';

const PASS = 50_000;
const FAIL = 100_000;

export const markdownSize = copyCheck('markdown-size', ({ url, text }) => {
  const { length } = [...text];   // code points, as served
  const status = length <= PASS ? 'pass' : length <= FAIL ? 'warn' : 'fail';
  return { status, message: `${url} has ${length} characters of markdown` };
});
