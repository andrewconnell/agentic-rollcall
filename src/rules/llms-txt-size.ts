import type { Check } from '../own/check.ts';
import { readLlmsTxt } from './llms-txt.ts';

const PASS = 50_000;
const FAIL = 100_000;

export const llmsTxtSize: Check = {
  rule: 'llms-txt-size',
  judges: 'site',
  async run(ctx) {
    const { url, body, why } = await readLlmsTxt(ctx);
    if (why !== null) return { status: 'skip', message: `no llms.txt to read: ${url} ${why}` };
    const { length } = [...body];   // code points, as served
    const status = length <= PASS ? 'pass' : length <= FAIL ? 'warn' : 'fail';
    return { status, message: `${url} has ${length} characters` };
  },
};
