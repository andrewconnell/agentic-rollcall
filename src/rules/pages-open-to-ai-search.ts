// The rule ai-crawlers-allowed judges the root of the site, so a crawler that
// may not fetch it is not judged here: one line of robots.txt fails one rule.
import { cut, perRun, type Check } from '../own/check.ts';
import { notIndexable } from '../own/indexing.ts';
import {
  allows, ANSWERING_CRAWLERS, listedAgents, productToken, readRobots, rulesFor, type AgentRules,
} from '../own/robots.ts';

// `own`: only the rules of groups that name the crawler and not also every crawler
interface Judged { agent: string; rules: AgentRules; own: AgentRules }
interface Policy { url: string; why: string | null; judged: Judged[]; google: AgentRules; everyone: AgentRules }

const policyOf = perRun(async (ctx): Promise<Policy> => {
  const { url, robots, why } = await readRobots(ctx);
  const apart = {
    ...robots, groups: robots.groups.filter(({ agents }) => !agents.some((agent) => productToken(agent) === '*')),
  };
  const judged = ANSWERING_CRAWLERS
    .map((agent) => ({ agent, rules: rulesFor(robots, agent), own: rulesFor(apart, agent) }))
    .filter(({ rules }) => allows(rules, '/'));
  return { url, why, judged, google: rulesFor(robots, 'Googlebot'), everyone: rulesFor(robots, '*') };
});

export const pagesOpenToAiSearch: Check = {
  rule: 'pages-open-to-ai-search',
  judges: 'page',
  async run(page, ctx) {
    const unlisted = notIndexable(page);
    if (unlisted !== null) {
      return { status: 'skip', message: `search engines are not asked to list this address: ${unlisted}` };
    }
    const { url, why, judged, google, everyone } = await policyOf(ctx);
    if (why !== null) return { status: 'pass', message: `no rule shuts a crawler out: ${url} ${why}` };
    if (judged.length === 0) {
      return {
        status: 'skip',
        message: `${url} allows no AI search crawler to fetch /, which the rule ai-crawlers-allowed judges`,
      };
    }
    const { pathname, search } = new URL(page.response.finalUrl);
    const path = pathname + search;
    const open = judged.filter(({ rules }) => allows(rules, path)).map(({ agent }) => agent);
    if (open.length === judged.length) {
      return { status: 'pass', message: `${url} allows ${listedAgents(open)} to fetch ${cut(path)}` };
    }
    const shut = judged.map(({ agent }) => agent).filter((agent) => !open.includes(agent));
    const found = `${url} does not allow ${listedAgents(shut)} to fetch ${cut(path)}`;
    if (!allows(google, path)) {
      return { status: 'skip', message: `search engines may not fetch this address either: ${found}, nor Googlebot` };
    }
    if (open.length > 0) return { status: 'warn', message: `${found}, and allows ${listedAgents(open)}` };
    // A rule for every crawler was not written against AI, also where Googlebot has a group of its own. A
    // group that names a crawler does not inherit it, so one that repeats it was not either.
    return allows(everyone, path) && judged.some(({ own }) => !allows(own, path))
      ? { status: 'fail', message: `${found}, and allows Googlebot` }
      : { status: 'warn', message: `${found} by its rules for every crawler, and allows Googlebot` };
  },
};
