// An owner's rule for a crawler is an Allow or Disallow line, so a group that
// names one and has neither only warns.
import type { Check } from '../own/check.ts';
import { AI_CRAWLERS, namedAgents, OTHER_AI_AGENTS, productToken, readRobots } from '../own/robots.ts';

const KNOWN = [...AI_CRAWLERS, ...OTHER_AI_AGENTS];

export const aiCrawlerRules: Check = {
  rule: 'ai-crawler-rules',
  judges: 'site',
  async run(ctx) {
    const { url, lines, why } = await readRobots(ctx);
    if (why !== null) return { status: 'fail', message: `no rules for AI crawlers: ${url} ${why}` };
    const { named, ruled } = namedAgents(lines);
    const among = (tokens: Set<string>): string[] => KNOWN.filter((agent) => tokens.has(productToken(agent)));
    const listed = (agents: string[]): string => (agents.length > 5
      ? `${agents.slice(0, 5).join(', ')} and ${agents.length - 5} more` : agents.join(', '));
    const withRules = among(ruled);
    if (withRules.length > 0) return { status: 'pass', message: `${url} has rules for ${listed(withRules)}` };
    const only = among(named);
    return only.length > 0
      ? { status: 'warn', message: `${url} names ${listed(only)}, but no group that does has an Allow or Disallow line` }
      : { status: 'fail', message: `${url} names no known AI crawler` };
  },
};
