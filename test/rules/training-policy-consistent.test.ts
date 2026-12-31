import { describe, expect, it } from 'vitest';
import { ANSWERING_CRAWLERS, TRAINING_CRAWLERS } from '../../src/own/robots.ts';
import { HUGE, judge } from './context.ts';

const ROBOTS = 'https://a.test/robots.txt';
const ALL = 'GPTBot, ClaudeBot, Google-Extended, Amazonbot, Applebot-Extended, CCBot, Bytespider, meta-externalagent';
const run = (answer: Parameters<typeof judge>[1][string]) => judge('training-policy-consistent', { '/robots.txt': answer });
const blocked = (agents: readonly string[], line = 'Disallow: /'): string =>
  [...agents.map((agent) => `User-agent: ${agent}`), line, ''].join('\n');

describe('training-policy-consistent', () => {
  it.each([
    ['all are blocked by name', blocked(TRAINING_CRAWLERS)],
    ['every crawler is blocked', 'User-agent: *\nDisallow: /'],
  ])('passes when %s', async (_name, body) => {
    await expect(run({ body })).resolves.toEqual({
      status: 'pass', message: `${ROBOTS} closes / to each name that it can steer model training by: ${ALL}`,
    });
  });

  it.each([
    ['nothing is said', ''],
    ['only a part of the site is closed to one', blocked(['CCBot'], 'Disallow: /private')],
    ['only the shared token is blocked', blocked(['__usage_ai-training'])],
    ['only a usage preference speaks about training', 'User-agent: *\nContent-Signal: ai-train=no\nContent-Usage: train-ai=n\nAllow: /'],
    ['only a smaller crawler is blocked', blocked(['omgili'])],
    ['only the crawlers of AI search are blocked', blocked(ANSWERING_CRAWLERS)],
  ])('passes when %s', async (_name, body) => {
    await expect(run({ body })).resolves.toEqual({
      status: 'pass', message: `${ROBOTS} leaves / open to each name that it can steer model training by: ${ALL}`,
    });
  });

  it('warns and names both groups when the answers differ', async () => {
    await expect(run({ body: blocked(['GPTBot']) })).resolves.toEqual({
      status: 'warn',
      message: `${ROBOTS} gives different answers about model training: / is closed to GPTBot, and open to `
        + 'ClaudeBot, Google-Extended, Amazonbot, Applebot-Extended, CCBot, Bytespider, meta-externalagent',
    });
    await expect(run({ body: `${blocked(['*'])}${blocked(['Google-Extended'], 'Allow: /')}` })).resolves.toEqual({
      status: 'warn',
      message: `${ROBOTS} gives different answers about model training: / is closed to GPTBot, ClaudeBot, Amazonbot, `
        + 'Applebot-Extended, CCBot, Bytespider, meta-externalagent, and open to Google-Extended',
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ body: '<html>', type: 'text/html' }, 'is HTML, not a text file'],
  ])('passes with no robots.txt: %o', async (answer, why) => {
    await expect(run(answer)).resolves.toEqual({
      status: 'pass', message: `no rule treats training crawlers differently: ${ROBOTS} ${why}`,
    });
  });

  it('cannot judge a file that it cannot read', async () => {
    await expect(run({ status: 503 })).rejects.toThrow(`${ROBOTS} answered 503`);
    await expect(run(HUGE)).rejects.toThrow('larger than 5 MB');
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
  });
});
