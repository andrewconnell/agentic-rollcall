import { describe, expect, it } from 'vitest';
import { HUGE, judge } from './context.ts';

const run = (answer: Parameters<typeof judge>[1][string]) => judge('ai-crawlers-allowed', { '/robots.txt': answer });

describe('ai-crawlers-allowed', () => {
  it('passes when no search crawler or user agent is shut out', async () => {
    await expect(run({ body: 'User-agent: *\nDisallow: /admin' })).resolves.toEqual({
      status: 'pass',
      message: 'https://a.test/robots.txt allows OAI-SearchBot, ChatGPT-User, Claude-User, Claude-SearchBot, '
        + 'PerplexityBot, Perplexity-User to fetch /',
    });
  });

  it('passes a site that shuts out only crawlers that collect for training', async () => {
    const body = 'User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: CCBot\nDisallow: /';
    await expect(run({ body })).resolves.toMatchObject({ status: 'pass' });
  });

  it('fails and names those shut out', async () => {
    const body = 'User-agent: ChatGPT-User\nUser-agent: PerplexityBot\nDisallow: /';
    await expect(run({ body })).resolves.toEqual({
      status: 'fail', message: 'https://a.test/robots.txt does not allow ChatGPT-User, PerplexityBot to fetch /',
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ status: 403, body: 'User-agent: *\nDisallow: /' }, 'answered 403'],
    [{ body: '<html>', type: 'text/html' }, 'is HTML, not a text file'],
  ])('passes with no robots.txt: %o', async (answer, why) => {
    await expect(run(answer)).resolves.toEqual({
      status: 'pass', message: `no rule shuts a crawler out: https://a.test/robots.txt ${why}`,
    });
  });

  it('reads a text file that is labelled HTML', async () => {
    await expect(run({ body: 'User-agent: *\nDisallow: /', type: 'text/html' })).resolves.toMatchObject({ status: 'fail' });
  });

  it.each([429, 500, 503])('cannot judge a site that answers %i', async (status) => {
    await expect(run({ status })).rejects.toThrow(`https://a.test/robots.txt answered ${status}`);
  });

  it('cannot judge a file over 5 MB or a failed request', async () => {
    await expect(run(HUGE)).rejects.toThrow('https://a.test/robots.txt is larger than 5 MB');
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
  });
});
