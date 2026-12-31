// What passes is a rule a reader can act on. A usage preference asks a crawler
// not to train on what it fetched, and blocks none, so it only warns.
import { cut, type Check } from '../own/check.ts';
import {
  isAllowed, listedAgents, namedAgents, OTHER_TRAINING_AGENTS, productToken, readRobots, signalsOf, TRAINING_CRAWLERS,
  TRAINING_TOKEN, usageOf, type RobotsLine,
} from '../own/robots.ts';

const TRAINING = [...TRAINING_CRAWLERS, ...OTHER_TRAINING_AGENTS];

const aboutTraining = ({ key, value }: RobotsLine): boolean =>
  (key === 'content-signal' && signalsOf(value).some(({ use }) => use === 'ai-train'))
  || (key === 'content-usage' && usageOf(value).some(({ use }) => use === 'train-ai'));

export const trainingCrawlerPolicy: Check = {
  rule: 'training-crawler-policy',
  judges: 'site',
  async run(ctx) {
    const { url, lines, robots, why } = await readRobots(ctx);
    if (why !== null) return { status: 'fail', message: `no policy for training crawlers: ${url} ${why}` };
    const { ruled } = namedAgents(lines);
    // the shared token counts only by its own group, never by the group for `*`
    const judged = ruled.has(TRAINING_TOKEN) ? [...TRAINING, TRAINING_TOKEN] : TRAINING;
    if (judged.some((agent) => ruled.has(productToken(agent))) || !isAllowed(robots, '*', '/')) {
      const blocked = judged.filter((agent) => !isAllowed(robots, productToken(agent), '/'));
      return {
        status: 'pass',
        message: blocked.length > 0
          ? `${url} does not allow ${listedAgents(blocked)} to fetch /`
          : `${url} has rules for training crawlers and blocks none from /`,
      };
    }
    const preference = lines.find(aboutTraining);
    if (preference === undefined) return { status: 'fail', message: `${url} states no policy for training crawlers` };
    const name = preference.key === 'content-signal' ? 'Content-Signal' : 'Content-Usage';
    return {
      status: 'warn',
      message: `only a usage preference in ${url} speaks about training: ${name}: ${cut(preference.value)}`,
    };
  },
};
