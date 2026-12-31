import { notTextFile, requireAnswer, type Check } from '../own/check.ts';
import type { Fetched } from '../own/fetcher.ts';
import { NotReadError, readAddress } from '../own/files.ts';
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
    let unread: { error: unknown } | null = null;
    for (const path of PATHS) {
      let response: Fetched;
      try {
        response = await readAddress(ctx, path, { guessed: true });
      } catch (error) {
        if (!(error instanceof NotReadError)) throw error;
        unread ??= { error };
        continue;
      }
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
    if (unread !== null) throw unread.error;
    const why = asked.map((response) => `${response.url} ${noPolicy(response)}`);
    return { status: 'fail', message: `no policy: ${why.join('; ')}` };
  },
};
