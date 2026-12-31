import { describe, expect, it } from 'vitest';
import { judge } from './context.ts';

const URL_ = 'https://a.test/robots.txt';
const robots = (body: string) => judge('ai-crawler-rules', { '/robots.txt': { body } });

describe('ai-crawler-rules', () => {
  it('passes a rule in a group that names an AI crawler, and names up to five', async () => {
    expect(await robots('User-agent: gptbot/1.0\nDisallow:')).toEqual({
      status: 'pass', message: `${URL_} has rules for GPTBot`,
    });
    const text = ['GPTBot', 'ClaudeBot', 'CCBot', 'PerplexityBot', 'Bytespider', 'AI2Bot', 'Diffbot']
      .map((agent) => `User-agent: ${agent}\n`).join('');
    expect(await robots(`${text}Allow: /`)).toEqual({
      status: 'pass', message: `${URL_} has rules for GPTBot, ClaudeBot, PerplexityBot, CCBot, Bytespider and 2 more`,
    });
  });

  it('warns when the group that names one has no rule', async () => {
    expect(await robots('User-agent: CCBot\nContent-Signal: ai-train=no\nUser-agent: *\nDisallow: /')).toEqual({
      status: 'warn', message: `${URL_} names CCBot, but no group that does has an Allow or Disallow line`,
    });
  });

  it('fails when no AI crawler is named', async () => {
    expect(await robots('User-agent: *\nDisallow: /')).toEqual({
      status: 'fail', message: `${URL_} names no known AI crawler`,
    });
  });

  it('fails with no robots.txt, or HTML in its place', async () => {
    expect(await judge('ai-crawler-rules', {})).toEqual({ status: 'fail', message: `no rules for AI crawlers: ${URL_} answered 404` });
    expect(await judge('ai-crawler-rules', { '/robots.txt': { body: '<!doctype html><p>hi', type: 'text/html' } }))
      .toEqual({ status: 'fail', message: `no rules for AI crawlers: ${URL_} is HTML, not a text file` });
  });

  it('does not judge a server that fails', async () => {
    await expect(judge('ai-crawler-rules', { '/robots.txt': { status: 503 } })).rejects.toThrow('503');
  });
});
