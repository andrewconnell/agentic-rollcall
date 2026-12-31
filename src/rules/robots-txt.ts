import { notTextFile, type Check } from '../own/check.ts';
import { readFile } from '../own/files.ts';
import { parseRobots } from '../own/robots.ts';

export const robotsTxt: Check = {
  rule: 'robots-txt',
  judges: 'site',
  async run(ctx) {
    const response = await readFile(ctx, '/robots.txt');
    const why = notTextFile(response)
      ?? (parseRobots(response.body).groups.length === 0 ? 'has no User-agent line' : null);
    return why === null
      ? { status: 'pass', message: `${response.url} is served with a User-agent line` }
      : { status: 'fail', message: `${response.url} ${why}` };
  },
};
