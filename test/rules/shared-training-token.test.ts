import { describe, expect, it } from 'vitest';
import { judge } from './context.ts';

const URL_ = 'https://a.test/robots.txt';
const robots = (body: string) => judge('shared-training-token', { '/robots.txt': { body } });

describe('shared-training-token', () => {
  it('passes a rule for the token and says whether / is allowed', async () => {
    expect(await robots('User-agent: __USAGE_AI-TRAINING\nDisallow: /')).toEqual({
      status: 'pass', message: `${URL_} has a group for __usage_ai-training that does not allow /`,
    });
    expect(await robots('User-agent: *\nDisallow: /\nUser-agent: __usage_ai-training\nDisallow:')).toEqual({
      status: 'pass', message: `${URL_} has a group for __usage_ai-training that allows /`,
    });
  });

  it('warns when the group has no rule', async () => {
    expect(await robots('User-agent: __usage_ai-training')).toEqual({
      status: 'warn', message: `${URL_} names __usage_ai-training, but its group has no Allow or Disallow line`,
    });
  });

  it('fails when the token is not named', async () => {
    expect(await robots('User-agent: *\nDisallow: /')).toEqual({
      status: 'fail', message: `${URL_} does not name __usage_ai-training`,
    });
  });

  it('fails with no robots.txt, or HTML in its place', async () => {
    expect(await judge('shared-training-token', {})).toEqual({ status: 'fail', message: `no group for __usage_ai-training: ${URL_} answered 404` });
    expect(await judge('shared-training-token', { '/robots.txt': { body: '<!doctype html><p>hi', type: 'text/html' } }))
      .toEqual({ status: 'fail', message: `no group for __usage_ai-training: ${URL_} is HTML, not a text file` });
  });

  it('does not judge a server that fails', async () => {
    await expect(judge('shared-training-token', { '/robots.txt': { status: 503 } })).rejects.toThrow('503');
  });
});
