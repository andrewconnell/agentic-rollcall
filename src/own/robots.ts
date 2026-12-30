// robots.txt as RFC 9309 reads it.

export interface RobotsGroup { agents: string[]; allow: string[]; disallow: string[] }
export interface Robots { groups: RobotsGroup[]; sitemaps: string[] }

export const AI_CRAWLERS: readonly string[] = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot',
  'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Amazonbot', 'Applebot-Extended', 'CCBot',
  'Bytespider', 'meta-externalagent',
];

export function parseRobots(text: string): Robots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let group: RobotsGroup | undefined;
  let naming = false;           // the last rule or agent line was a User-agent
  // trim also takes the byte order mark
  for (const line of text.split(/\r\n|\r|\n/)) {
    const content = line.split('#')[0]!;
    const colon = content.indexOf(':');
    if (colon === -1) continue;
    const key = content.slice(0, colon).trim().toLowerCase();
    const value = content.slice(colon + 1).trim();
    if (key === 'sitemap') {
      if (value !== '') sitemaps.push(value);
    } else if (key === 'user-agent') {
      if (value === '') continue;
      if (!naming) {
        group = { agents: [], allow: [], disallow: [] };
        groups.push(group);
      }
      group!.agents.push(value);
      naming = true;
    } else if (key === 'allow' || key === 'disallow') {
      // an empty rule rules nothing out, but still ends the list of agents
      if (value !== '') group?.[key].push(value);
      naming = false;
    }
  }
  return { groups, sitemaps };
}

// `*` is any run of characters and a final `$` the end of the path. Each part
// is looked for once, so no pattern of a hostile file can make this backtrack.
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const [first, ...rest] = (anchored ? pattern.slice(0, -1) : pattern).split('*');
  if (!path.startsWith(first!)) return false;
  const last = anchored ? rest.pop() : undefined;
  let end = first!.length;
  for (const part of rest) {
    const found = path.indexOf(part, end);
    if (found === -1) return false;
    end = found + part.length;
  }
  if (last !== undefined) return path.length - last.length >= end && path.endsWith(last);
  return !anchored || end === path.length;
}

// the product token of a User-agent line: `GPTBot/1.0` names `gptbot`
const token = (agent: string): string => /^(\*|[a-z_-]*)/i.exec(agent)![0].toLowerCase();

/** Whether the agent may fetch the path: its own groups, else those for `*`;
 *  the longest rule that matches decides, and Allow wins a tie. */
export function isAllowed(robots: Robots, agent: string, path: string): boolean {
  if (path === '/robots.txt') return true;
  const named = (name: string): RobotsGroup[] =>
    robots.groups.filter((group) => group.agents.some((line) => token(line) === name));
  let groups = named(agent.toLowerCase());
  if (groups.length === 0) groups = named('*');
  const longest = (patterns: string[]): number => patterns.reduce(
    (length, pattern) => (matches(pattern, path) ? Math.max(length, pattern.length) : length), 0);
  return longest(groups.flatMap((group) => group.allow)) >= longest(groups.flatMap((group) => group.disallow));
}
