// The rule is about AI search crawlers and agents that act for a user, so
// shutting out a crawler that only collects for training does not fail it.
import type { Check } from '../own/check.ts';
import { ANSWERING_CRAWLERS, isAllowed, readRobots } from '../own/robots.ts';

export const aiCrawlersAllowed: Check = {
  rule: 'ai-crawlers-allowed',
  judges: 'site',
  async run(ctx) {
    const { url, robots, why } = await readRobots(ctx);
    if (why !== null) return { status: 'pass', message: `no rule shuts a crawler out: ${url} ${why}` };
    const shut = ANSWERING_CRAWLERS.filter((agent) => !isAllowed(robots, agent, '/'));
    return shut.length === 0
      ? { status: 'pass', message: `${url} allows ${ANSWERING_CRAWLERS.join(', ')} to fetch /` }
      : { status: 'fail', message: `${url} does not allow ${shut.join(', ')} to fetch /` };
  },
};
