// Only the root of the site is compared, and only what steers crawling or the
// use of what was crawled by name: a usage preference beside it contradicts nothing.
import type { Check } from '../own/check.ts';
import { isAllowed, readRobots, TRAINING_CRAWLERS } from '../own/robots.ts';

export const trainingPolicyConsistent: Check = {
  rule: 'training-policy-consistent',
  judges: 'site',
  async run(ctx) {
    const { url, robots, why } = await readRobots(ctx);
    if (why !== null) return { status: 'pass', message: `no rule treats training crawlers differently: ${url} ${why}` };
    const open = TRAINING_CRAWLERS.filter((agent) => isAllowed(robots, agent, '/'));
    const shut = TRAINING_CRAWLERS.filter((agent) => !open.includes(agent));
    // some of the names are no crawlers, so the messages do not say that they fetch
    if (open.length > 0 && shut.length > 0) {
      return {
        status: 'warn',
        message: `${url} gives different answers about model training: / is closed to ${shut.join(', ')}, `
          + `and open to ${open.join(', ')}`,
      };
    }
    return {
      status: 'pass',
      message: `${url} ${shut.length === 0 ? 'leaves / open' : 'closes /'} to each name that it can steer model `
        + `training by: ${TRAINING_CRAWLERS.join(', ')}`,
    };
  },
};
