// robots.txt as RFC 9309 reads it.
import { notTextFile, perRun } from './check.ts';
import { readFile } from './files.ts';

// `allow` and `disallow` as `escapedRule` writes them
export interface RobotsGroup { agents: string[]; allow: string[]; disallow: string[] }
export interface Robots { groups: RobotsGroup[]; sitemaps: string[] }

export const AI_CRAWLERS: readonly string[] = [
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot',
  'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Amazonbot', 'Applebot-Extended', 'CCBot',
  'Bytespider', 'meta-externalagent',
];

// the crawlers above, and below, that collect model training data
export const TRAINING_CRAWLERS: readonly string[] = [
  'GPTBot', 'ClaudeBot', 'Google-Extended', 'Amazonbot', 'Applebot-Extended', 'CCBot', 'Bytespider',
  'meta-externalagent',
];
// the crawlers above that fetch for a search or for a user, and not only to collect for training
export const ANSWERING_CRAWLERS: readonly string[] = AI_CRAWLERS.filter((agent) => !TRAINING_CRAWLERS.includes(agent));
export const OTHER_TRAINING_AGENTS: readonly string[] = [
  'anthropic-ai', 'claude-web', 'cohere-ai', 'cohere-training-data-crawler', 'FacebookBot', 'Diffbot', 'omgili',
  'omgilibot', 'Timpibot', 'Ai2Bot',
];
const OTHER_ANSWERING_AGENTS = [
  'DuckAssistBot', 'MistralAI-User', 'Amzn-SearchBot', 'Amzn-User', 'meta-externalfetcher',
];
export const OTHER_AI_AGENTS: readonly string[] = [...OTHER_TRAINING_AGENTS, ...OTHER_ANSWERING_AGENTS];

/** The token of the one group for every training crawler that honors it (draft-kelley-aipref-training-preference-signal). */
export const TRAINING_TOKEN = '__usage_ai-training';

/** A `key: value` line; `agents` are the product tokens of its group, one list that the group's lines share. */
export interface RobotsLine { key: string; value: string; agents: string[] }

export function robotsLines(text: string): RobotsLine[] {
  const lines: RobotsLine[] = [];
  let agents: string[] = [];
  let naming = false;           // the last rule or agent line was a User-agent
  // trim also takes the byte order mark
  for (const line of text.split(/\r\n|\r|\n/)) {
    const content = line.split('#')[0]!;
    const colon = content.indexOf(':');
    if (colon === -1) continue;
    const key = content.slice(0, colon).trim().toLowerCase();
    const value = content.slice(colon + 1).trim();
    if (key === 'user-agent' && value !== '') {
      if (!naming) agents = [];
      agents.push(productToken(value));
      naming = true;
    } else if (['allow', 'disallow', 'content-signal', 'content-usage'].includes(key)) {
      naming = false;
    }
    lines.push({ key, value, agents });
  }
  return lines;
}

export function parseRobots(text: string): Robots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let group: RobotsGroup | undefined;
  let agents: string[] | undefined;
  for (const line of robotsLines(text)) {
    const { key, value } = line;
    if (key === 'sitemap') {
      if (value !== '') sitemaps.push(value);
    } else if (key === 'user-agent') {
      if (value === '') continue;
      if (line.agents !== agents) {
        agents = line.agents;
        group = { agents: [], allow: [], disallow: [] };
        groups.push(group);
      }
      group!.agents.push(value);
    } else if (key === 'allow' || key === 'disallow') {
      // an empty rule rules nothing out
      if (value !== '') group?.[key].push(escapedRule(value));
    }
  }
  return { groups, sitemaps };
}

/** The product tokens that a group names, and those that have an Allow or Disallow line in such a group. */
export function namedAgents(lines: RobotsLine[]): { named: Set<string>; ruled: Set<string> } {
  const named = new Set<string>();
  const ruled = new Set<string>();
  // each list once: a hostile file has many lines over many agents
  const seen = new Set<string[]>();
  const counted = new Set<string[]>();
  for (const { key, agents } of lines) {
    if (!seen.has(agents)) {
      seen.add(agents);
      for (const agent of agents) named.add(agent);
    }
    if ((key === 'allow' || key === 'disallow') && !counted.has(agents)) {
      counted.add(agents);
      for (const agent of agents) ruled.add(agent);
    }
  }
  return { named, ruled };
}

/** Agent names as a message lists them, a long list cut short. */
export const listedAgents = (agents: string[]): string => (agents.length > 5
  ? `${agents.slice(0, 5).join(', ')} and ${agents.length - 5} more` : agents.join(', '));

export type Preference = { use: string; allowed: boolean };

// both preference lines may start with the path that they apply to
const afterPath = (value: string): string => value.trim().replace(/^\/\S*/, '');

/** The preferences of a Content-Signal value. */
export function signalsOf(value: string): Preference[] {
  return afterPath(value).split(',').flatMap((member) => {
    const [use, answer] = member.toLowerCase().split('=').map((part) => part.trim());
    if (!['search', 'ai-input', 'ai-train'].includes(use!) || (answer !== 'yes' && answer !== 'no')) return [];
    return [{ use: use!, allowed: answer === 'yes' }];
  });
}

/** The preferences of a Content-Usage value: case counts, and the last value of a label wins. */
export function usageOf(value: string): Preference[] {
  const labels = new Map<string, string | undefined>();
  for (const member of afterPath(value).split(',')) {
    const [label, answer] = member.split(';')[0]!.trim().split('=');
    labels.set(label!, answer);
  }
  return [...labels].flatMap(([use, answer]) => (
    ['train-ai', 'ai-use', 'search'].includes(use) && (answer === 'y' || answer === 'n')
      ? [{ use, allowed: answer === 'y' }] : []));
}

/** The site's robots.txt, read once in a run. `why` says why there is none to read, and is null when there is. */
export const readRobots = perRun(async (
  ctx,
): Promise<{ url: string; lines: RobotsLine[]; robots: Robots; why: string | null }> => {
  const response = await readFile(ctx, '/robots.txt');
  const why = notTextFile(response);
  const body = why === null ? response.body : '';
  return { url: response.url, lines: robotsLines(body), robots: parseRobots(body), why };
});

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

/** The product token of a User-agent line: `GPTBot/1.0` names `gptbot`. */
export const productToken = (agent: string): string => /^(\*|[a-z_-]*)/i.exec(agent)![0].toLowerCase();

// The one way to write an address that two are compared in: what is not ASCII escaped, and nothing
// escaped that needs no escape. A URL has the first already, and a robots.txt often does not.
const escaped = (path: string): string => path.replace(/[^\x00-\x7f]+/g, encodeURIComponent)
  .replace(/%[0-9a-f]{2}/gi, (code) => {
    const character = String.fromCharCode(Number.parseInt(code.slice(1), 16));
    return /[\w.~-]/.test(character) ? character : code.toUpperCase();
  });

// `*`, and `$` at the end, are signs in a rule only: elsewhere they are the characters, which a
// rule can also write as `%2A` and `%24`
const escapedRule = (rule: string): string => escaped(rule).replace(/\$(?!$)/g, '%24');
const escapedPath = (path: string): string => escaped(path).replaceAll('$', '%24').replaceAll('*', '%2A');

/** The `Allow` and `Disallow` values that hold for one crawler, escaped as those of a group. */
export interface AgentRules { allow: string[]; disallow: string[] }

/** The rules of the groups that name the agent, else of those for `*`. */
export function rulesFor(robots: Robots, agent: string): AgentRules {
  const named = (name: string): RobotsGroup[] =>
    robots.groups.filter((group) => group.agents.some((line) => productToken(line) === name));
  let groups = named(agent.toLowerCase());
  if (groups.length === 0) groups = named('*');
  const all = (key: keyof AgentRules): string[] => groups.flatMap((group) => group[key]);
  return { allow: all('allow'), disallow: all('disallow') };
}

/** Whether the rules let the path be fetched: the longest one that matches decides, and Allow wins a tie. */
export function allows({ allow, disallow }: AgentRules, path: string): boolean {
  if (path === '/robots.txt') return true;
  const asked = escapedPath(path);
  const longest = (patterns: string[]): number => patterns.reduce(
    (length, pattern) => (matches(pattern, asked) ? Math.max(length, pattern.length) : length), 0);
  return longest(allow) >= longest(disallow);
}

/** Whether the agent may fetch the path. For many paths, read `rulesFor` once and ask `allows`. */
export const isAllowed = (robots: Robots, agent: string, path: string): boolean => allows(rulesFor(robots, agent), path);
