// A crawler that honors the token reads only the groups that name it, never
// the group for `*`.
import type { Check } from '../own/check.ts';
import { isAllowed, namedAgents, readRobots, TRAINING_TOKEN } from '../own/robots.ts';

export const sharedTrainingToken: Check = {
  rule: 'shared-training-token',
  judges: 'site',
  async run(ctx) {
    const { url, lines, robots, why } = await readRobots(ctx);
    if (why !== null) return { status: 'fail', message: `no group for ${TRAINING_TOKEN}: ${url} ${why}` };
    const { named, ruled } = namedAgents(lines);
    if (ruled.has(TRAINING_TOKEN)) {
      const allows = isAllowed(robots, TRAINING_TOKEN, '/') ? 'allows /' : 'does not allow /';
      return { status: 'pass', message: `${url} has a group for ${TRAINING_TOKEN} that ${allows}` };
    }
    return named.has(TRAINING_TOKEN)
      ? { status: 'warn', message: `${url} names ${TRAINING_TOKEN}, but its group has no Allow or Disallow line` }
      : { status: 'fail', message: `${url} does not name ${TRAINING_TOKEN}` };
  },
};
