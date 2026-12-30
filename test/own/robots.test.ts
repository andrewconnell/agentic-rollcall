import { describe, expect, it } from 'vitest';
import { AI_CRAWLERS, isAllowed, parseRobots } from '../../src/own/robots.ts';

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
