// The rule is about AI search crawlers and agents that act for a user, so
// shutting out a crawler that only collects for training does not fail it.
import { notTextFile, readFile, type Check } from '../own/check.ts';
import { AI_CRAWLERS, isAllowed, parseRobots } from '../own/robots.ts';

const TRAINING = new Set([
  'GPTBot', 'ClaudeBot', 'Google-Extended', 'Amazonbot', 'Applebot-Extended', 'CCBot', 'Bytespider',
  'meta-externalagent',
]);
const JUDGED = AI_CRAWLERS.filter((agent) => !TRAINING.has(agent));

export const aiCrawlersAllowed: Check = {
  rule: 'ai-crawlers-allowed',
  judges: 'site',
  async run(ctx) {
    const response = await readFile(ctx, '/robots.txt');
    const { url, status, body } = response;
    // RFC 9309: a server error says nothing about what is allowed
    if (status >= 500) throw new Error(`${url} answered ${status}`);
    const why = notTextFile(response);
    if (why !== null) return { status: 'pass', message: `no rule shuts a crawler out: ${url} ${why}` };
    const robots = parseRobots(body);
    const shut = JUDGED.filter((agent) => !isAllowed(robots, agent, '/'));
    return shut.length === 0
      ? { status: 'pass', message: `${url} allows ${JUDGED.join(', ')} to fetch /` }
      : { status: 'fail', message: `${url} does not allow ${shut.join(', ')} to fetch /` };
  },
};
