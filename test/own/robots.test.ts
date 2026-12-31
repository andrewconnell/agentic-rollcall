import { describe, expect, it } from 'vitest';
import {
  AI_CRAWLERS, allows, ANSWERING_CRAWLERS, isAllowed, OTHER_AI_AGENTS, rulesFor, parseRobots, robotsLines, signalsOf, TRAINING_CRAWLERS, TRAINING_TOKEN, usageOf,
} from '../../src/own/robots.ts';

const may = (text: string, agent = 'GPTBot', path = '/'): boolean => isAllowed(parseRobots(text), agent, path);

describe('parseRobots', () => {
  it('reads a byte order mark, CRLF, any case, comments and several agents over one group', () => {
    const text = [
      '\uFEFFuser-agent: GPTBot   # OpenAI', 'USER-AGENT: ClaudeBot', '# a whole line', 'Disallow: /private # why',
      'Allow: /private/open', 'sitemap: https://a.test/s.xml', '', 'User-agent: *', 'Disallow:',
    ].join('\r\n');
    expect(parseRobots(text)).toEqual({
      groups: [
        { agents: ['GPTBot', 'ClaudeBot'], allow: ['/private/open'], disallow: ['/private'] },
        { agents: ['*'], allow: [], disallow: [] },
      ],
      sitemaps: ['https://a.test/s.xml'],
    });
  });

  it('keeps a group open over a sitemap line, and ignores what it cannot use', () => {
    const text = 'Disallow: /early\nnot a rule\nUser-agent:\nUser-agent: a\nSitemap:\nSitemap: /s.xml\n'
      + 'Crawl-delay: 2\nUser-agent: b\rDisallow: /x';
    expect(parseRobots(text)).toEqual({
      groups: [{ agents: ['a', 'b'], allow: [], disallow: ['/x'] }],
      sitemaps: ['/s.xml'],
    });
  });

  it('ends the list of agents at an empty rule', () => {
    expect(parseRobots('User-agent: a\nDisallow:\nUser-agent: b\nDisallow: /').groups).toHaveLength(2);
  });
});

describe('isAllowed', () => {
  it('allows everything with no group, or an empty Disallow', () => {
    expect(may('')).toBe(true);
    expect(may('User-agent: *\nDisallow:')).toBe(true);
    expect(may('User-agent: other\nDisallow: /')).toBe(true);
  });

  it('takes the group that names the agent over the group for all', () => {
    const text = 'User-agent: *\nDisallow: /\n\nUser-agent: gptbot\nAllow: /';
    expect(may(text)).toBe(true);
    expect(may(text, 'CCBot')).toBe(false);
  });

  it('reads the product token of a group, and joins the groups of one agent', () => {
    const text = 'User-agent: GPTBot/1.0\nDisallow: /a\nUser-agent: *\nDisallow: /\nUser-agent: GPTBot\nDisallow: /b';
    expect([may(text, 'GPTBot', '/a'), may(text, 'GPTBot', '/b'), may(text, 'GPTBot', '/c')])
      .toEqual([false, false, true]);
    expect(may('User-agent: Claude\nDisallow: /', 'ClaudeBot')).toBe(true);
  });

  it('lets the longest match win, and Allow win a tie', () => {
    const text = 'User-agent: *\nDisallow: /docs\nAllow: /docs/open\nDisallow: /same\nAllow: /same';
    expect(may(text, 'x', '/docs/shut')).toBe(false);
    expect(may(text, 'x', '/docs/open/page')).toBe(true);
    expect(may(text, 'x', '/same')).toBe(true);
  });

  it.each<[string, string, boolean]>([
    ['/*.pdf', '/a/b.pdf', false],
    ['/*.pdf', '/a/b.html', true],
    ['/*.pdf$', '/a.pdf.html', true],
    ['/*.pdf$', '/a.pdf.pdf', false],
    ['/a*b*c', '/a-b-c-d', false],
    ['/a*b*c', '/a-c-b', true],
    ['/$', '/', false],
    ['/$', '/page', true],
    ['/ab*b$', '/ab', true],
  ])('matches Disallow: %s against %s', (pattern, path, allowed) => {
    expect(may(`User-agent: *\nDisallow: ${pattern}`, 'x', path)).toBe(allowed);
  });

  it('always allows /robots.txt', () => {
    expect(may('User-agent: *\nDisallow: /', 'x', '/robots.txt')).toBe(true);
  });
});

it('names the AI crawlers', () => {
  expect(AI_CRAWLERS).toEqual([
    'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot',
    'PerplexityBot', 'Perplexity-User', 'Google-Extended', 'Amazonbot', 'Applebot-Extended', 'CCBot',
    'Bytespider', 'meta-externalagent',
  ]);
});

describe('robotsLines', () => {
  it('gives each line with the product tokens of its group', () => {
    const text = [
      'Content-Signal: ai-train=no', 'User-Agent: GPTBot/1.0', 'User-agent: CCBot', 'DISALLOW:   # nothing',
      'not a line', 'Sitemap: https://a.test/s.xml # the map',
    ].join('\n');
    const agents = ['gptbot', 'ccbot'];
    expect(robotsLines(text)).toEqual([
      { key: 'content-signal', value: 'ai-train=no', agents: [] },
      { key: 'user-agent', value: 'GPTBot/1.0', agents },
      { key: 'user-agent', value: 'CCBot', agents },
      { key: 'disallow', value: '', agents },
      { key: 'sitemap', value: 'https://a.test/s.xml', agents },
    ]);
  });

  it.each(['Content-Signal', 'content-usage'])('ends the list of agents at a %s line', (key) => {
    const text = `User-agent: a\n${key}: x\nUser-agent: b\nDisallow: /`;
    expect(parseRobots(text).groups).toEqual([
      { agents: ['a'], allow: [], disallow: [] }, { agents: ['b'], allow: [], disallow: ['/'] },
    ]);
  });
});

describe('signalsOf', () => {
  it('reads the three names in any case, past a path, and ignores the rest', () => {
    expect(signalsOf('search=yes, ai-train=no, use=reference'))
      .toEqual([{ use: 'search', allowed: true }, { use: 'ai-train', allowed: false }]);
    expect(signalsOf('/blog/ AI-Train=NO')).toEqual([{ use: 'ai-train', allowed: false }]);
    expect(signalsOf('ai-input = yes')).toEqual([{ use: 'ai-input', allowed: true }]);
    expect(signalsOf('ai-train=maybe')).toEqual([]);
    expect(signalsOf('/blog/')).toEqual([]);
  });
});

describe('usageOf', () => {
  it.each<[string, Array<[string, boolean]>]>([
    ['train-ai=n', [['train-ai', false]]],
    ['/ai-ok/ train-ai=y', [['train-ai', true]]],
    ['search=y, ai-use=n;why=1', [['search', true], ['ai-use', false]]],
    ['train-ai;x=1, train-ai=y', [['train-ai', true]]],
    ['Train-AI=n', []],
    ['train-ai=y, train-ai', []],
    ['ai-train=n', []],
  ])('reads %s', (value, found) => {
    expect(usageOf(value)).toEqual(found.map(([use, allowed]) => ({ use, allowed })));
  });
});

it('names the crawlers that collect for training and the other AI agents', () => {
  expect(TRAINING_CRAWLERS).toEqual([
    'GPTBot', 'ClaudeBot', 'Google-Extended', 'Amazonbot', 'Applebot-Extended', 'CCBot', 'Bytespider',
    'meta-externalagent',
  ]);
  expect(OTHER_AI_AGENTS).toEqual([
    'anthropic-ai', 'claude-web', 'cohere-ai', 'cohere-training-data-crawler', 'FacebookBot', 'Diffbot', 'omgili',
    'omgilibot', 'Timpibot', 'Ai2Bot', 'DuckAssistBot', 'MistralAI-User', 'Amzn-SearchBot', 'Amzn-User',
    'meta-externalfetcher',
  ]);
  expect(TRAINING_TOKEN).toBe('__usage_ai-training');
});

describe('the rules of one crawler', () => {
  it('are escaped once, when the file is read', () => {
    const robots = parseRobots(`User-agent: *\n${`Disallow: /${'é'.repeat(100)}\n`.repeat(20_000)}`);
    expect(robots.groups[0]!.disallow[0]).toBe(`/${'%C3%A9'.repeat(100)}`);
    const start = performance.now();
    for (let time = 0; time < 200; time += 1) rulesFor(robots, 'GPTBot');
    expect(performance.now() - start).toBeLessThan(1000);
  });

  const robots = parseRobots([
    'User-agent: GPTBot', 'Disallow: /a', 'User-agent: other', 'Disallow: /o',
    'User-agent: gptbot/1.0', 'Allow: /a/open', 'User-agent: *', 'Disallow: /all',
  ].join('\n'));

  it('gathers the rules of every group that names the crawler', () => {
    expect(rulesFor(robots, 'GPTBot')).toEqual({ allow: ['/a/open'], disallow: ['/a'] });
  });

  it('takes the groups for * when no group names the crawler', () => {
    expect(rulesFor(robots, 'ClaudeBot')).toEqual({ allow: [], disallow: ['/all'] });
  });

  it('has no rules for an empty file', () => {
    expect(rulesFor(parseRobots(''), 'GPTBot')).toEqual({ allow: [], disallow: [] });
  });

  it('compares addresses however their characters are escaped', () => {
    const rules = rulesFor(parseRobots('User-agent: *\nDisallow: /größe\nDisallow: /%c3%a9\nDisallow: /%7eme\nDisallow: /a%2fb'), 'GPTBot');
    for (const path of ['/gr%C3%B6%C3%9Fe', '/gr%c3%b6%c3%9fe', '/%C3%A9', '/~me', '/a%2Fb']) {
      expect(allows(rules, path), path).toBe(false);
    }
    expect(allows(rules, '/a/b')).toBe(true);
  });

  it('takes an escaped $ or * in a rule for the character itself', () => {
    const rules = rulesFor(parseRobots('User-agent: *\nDisallow: /a%24\nDisallow: /b%2a\nDisallow: /c$d\nDisallow: /e$'), 'GPTBot');
    for (const path of ['/a$', '/a$/more', '/a%24', '/b*', '/b%2A', '/c$d', '/c%24d', '/e']) {
      expect(allows(rules, path), path).toBe(false);
    }
    for (const path of ['/a', '/b', '/bx', '/c', '/e$', '/ex']) expect(allows(rules, path), path).toBe(true);
  });

  it('lets Allow win a tie, and never keeps robots.txt away', () => {
    expect(allows({ allow: ['/a'], disallow: ['/a'] }, '/a')).toBe(true);
    expect(allows({ allow: [], disallow: ['/'] }, '/robots.txt')).toBe(true);
  });

  it('opens only the root with Allow: /$ and Disallow: /', () => {
    const rules = { allow: ['/$'], disallow: ['/'] };
    expect(allows(rules, '/')).toBe(true);
    expect(allows(rules, '/x')).toBe(false);
  });

  it('counts the crawlers that do not only collect for training', () => {
    expect(ANSWERING_CRAWLERS).toEqual(AI_CRAWLERS.filter((agent) => !TRAINING_CRAWLERS.includes(agent)));
    expect(ANSWERING_CRAWLERS).toContain('OAI-SearchBot');
    expect(ANSWERING_CRAWLERS).not.toContain('GPTBot');
  });
});
