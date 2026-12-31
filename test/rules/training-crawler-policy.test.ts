import { describe, expect, it } from 'vitest';
import { judge } from './context.ts';

const URL_ = 'https://a.test/robots.txt';
const robots = (body: string) => judge('training-crawler-policy', { '/robots.txt': { body } });

describe('training-crawler-policy', () => {
  it('passes a group for a training crawler and says which are blocked', async () => {
    expect(await robots('User-agent: GPTBot\nUser-agent: diffbot\nUser-agent: Ai2Bot\nDisallow: /')).toEqual({
      status: 'pass', message: `${URL_} does not allow GPTBot, Diffbot, Ai2Bot to fetch /`,
    });
    expect(await robots('User-agent: CCBot\nContent-Signal: ai-train=no\nAllow: /')).toEqual({
      status: 'pass', message: `${URL_} has rules for training crawlers and blocks none from /`,
    });
  });

  it('passes a group for the shared training token', async () => {
    expect(await robots('User-agent: __usage_ai-training\nDisallow: /')).toEqual({
      status: 'pass', message: `${URL_} does not allow __usage_ai-training to fetch /`,
    });
  });

  it('passes a rule that shuts every crawler out, and not one that lets every crawler in', async () => {
    expect(await robots('User-agent: *\nDisallow: /')).toEqual({
      status: 'pass',
      message: `${URL_} does not allow GPTBot, ClaudeBot, Google-Extended, Amazonbot, Applebot-Extended and 13 more to fetch /`,
    });
    expect(await robots('User-agent: *\nAllow: /')).toEqual({
      status: 'fail', message: `${URL_} states no policy for training crawlers`,
    });
  });

  it.each(['Content-Signal: ai-train=no', 'Content-Usage: train-ai=y'])('warns when only %s speaks', async (line) => {
    expect(await robots(`User-agent: *\n${line}\nAllow: /`)).toEqual({
      status: 'warn', message: `only a usage preference in ${URL_} speaks about training: ${line}`,
    });
  });

  it('fails a preference about something else', async () => {
    expect((await robots('Content-Signal: search=yes\nContent-Usage: search=y')).status).toBe('fail');
  });

  it('fails with no robots.txt, or HTML in its place', async () => {
    expect(await judge('training-crawler-policy', {})).toEqual({ status: 'fail', message: `no policy for training crawlers: ${URL_} answered 404` });
    expect(await judge('training-crawler-policy', { '/robots.txt': { body: '<!doctype html><p>hi', type: 'text/html' } }))
      .toEqual({ status: 'fail', message: `no policy for training crawlers: ${URL_} is HTML, not a text file` });
  });

  it('does not judge a server that fails', async () => {
    await expect(judge('training-crawler-policy', { '/robots.txt': { status: 503 } })).rejects.toThrow('503');
  });
});
