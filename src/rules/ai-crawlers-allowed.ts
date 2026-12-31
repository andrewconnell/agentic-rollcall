// The rule is about AI search crawlers and agents that act for a user, so
// shutting out a crawler that only collects for training does not fail it.
import { notTextFile, type Check } from '../own/check.ts';
import { readFile } from '../own/files.ts';
import { ANSWERING_CRAWLERS, isAllowed, parseRobots } from '../own/robots.ts';

export const aiCrawlersAllowed: Check = {
  rule: 'ai-crawlers-allowed',
  judges: 'site',
  async run(ctx) {
    const response = await readFile(ctx, '/robots.txt');
    const { url, body } = response;
    const why = notTextFile(response);
    if (why !== null) return { status: 'pass', message: `no rule shuts a crawler out: ${url} ${why}` };
    const robots = parseRobots(body);
    const shut = ANSWERING_CRAWLERS.filter((agent) => !isAllowed(robots, agent, '/'));
    return shut.length === 0
      ? { status: 'pass', message: `${url} allows ${ANSWERING_CRAWLERS.join(', ')} to fetch /` }
      : { status: 'fail', message: `${url} does not allow ${shut.join(', ')} to fetch /` };
  },
};
