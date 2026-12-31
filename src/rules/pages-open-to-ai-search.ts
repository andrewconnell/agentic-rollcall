// The rule ai-crawlers-allowed judges the root of the site, so a crawler that
// may not fetch it is not judged here: one line of robots.txt fails one rule.
import { cut, perRun, type Check } from '../own/check.ts';
import { notIndexable } from '../own/indexing.ts';
import { allows, ANSWERING_CRAWLERS, listedAgents, readRobots, rulesFor, type AgentRules } from '../own/robots.ts';

interface Policy { url: string; why: string | null; judged: Array<{ agent: string; rules: AgentRules }>; google: AgentRules }

const policyOf = perRun(async (ctx): Promise<Policy> => {
  const { url, robots, why } = await readRobots(ctx);
  const judged = ANSWERING_CRAWLERS.map((agent) => ({ agent, rules: rulesFor(robots, agent) }))
    .filter(({ rules }) => allows(rules, '/'));
  return { url, why, judged, google: rulesFor(robots, 'Googlebot') };
});

export const pagesOpenToAiSearch: Check = {
  rule: 'pages-open-to-ai-search',
  judges: 'page',
  async run(page, ctx) {
    const unlisted = notIndexable(page);
    if (unlisted !== null) {
      return { status: 'skip', message: `search engines are not asked to list this address: ${unlisted}` };
    }
    const { url, why, judged, google } = await policyOf(ctx);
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
    if (open.length > 0) return { status: 'warn', message: `${found}, and allows ${listedAgents(open)}` };
    // a rule that keeps Google out too was not written against AI
    return allows(google, path)
      ? { status: 'fail', message: `${found}, and allows Googlebot` }
      : { status: 'warn', message: `${found}, nor Googlebot` };
  },
};
