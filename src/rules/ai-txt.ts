import { notTextFile, requireAnswer, type Check } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';
import { robotsLines } from '../own/robots.ts';

const PATHS = ['/ai.txt', '/.well-known/ai.txt'];

/** Why the response is no text file with text, or null when it is one. */
const noPolicy = (response: Fetched): string | null =>
  notTextFile(response) ?? (response.body.trim() === '' ? 'is empty' : null);

export const aiTxt: Check = {
  rule: 'ai-txt',
  judges: 'site',
  async run(ctx) {
    const asked: Fetched[] = [];
    let file: Fetched | undefined;
    for (const path of PATHS) {
      const response = await ctx.fetcher.get(new URL(path, ctx.site).href);
      asked.push(response);
      if (noPolicy(response) === null) {
        file = response;
        break;
      }
    }
    if (file?.truncated) throw new Error(`${file.url} is larger than 5 MB`);
    if (file !== undefined && robotsLines(file.body).some(({ key, value }) => key !== '' && value !== '')) {
      return { status: 'pass', message: `${file.url} states a policy` };
    }
    // a busy or failed answer leaves open what the site serves there
    for (const response of asked) requireAnswer(response);
    if (file !== undefined) return { status: 'warn', message: `${file.url} has no "key: value" line` };
    const why = asked.map((response) => `${response.url} ${noPolicy(response)}`);
    return { status: 'fail', message: `no policy: ${why.join('; ')}` };
  },
};
