import { describe, expect, it } from 'vitest';
import { HUGE, judge } from './context.ts';

const run = (answer: Parameters<typeof judge>[1][string]) => judge('robots-txt', { '/robots.txt': answer });

describe('robots-txt', () => {
  it('passes a text file with a User-agent line', async () => {
    await expect(run({ body: 'User-agent: *\nDisallow:' })).resolves.toEqual({
      status: 'pass', message: 'https://a.test/robots.txt is served with a User-agent line',
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ body: 'User-agent: *', type: 'Text/HTML; charset=utf-8' }, 'is HTML'],
    [{ body: ' \n<!DOCTYPE html><p>no</p>' }, 'is HTML'],
    [{ body: '<HTML>User-agent: *</HTML>' }, 'is HTML'],
    [{ body: 'Disallow: /' }, 'has no User-agent line'],
  ])('fails %o', async (answer, why) => {
    const finding = await run(answer);
    expect(finding.status).toBe('fail');
    expect(finding.message).toContain(`https://a.test/robots.txt ${why}`);
  });

  it('cannot judge a file over 5 MB or a failed request', async () => {
    await expect(run(HUGE)).rejects.toThrow('https://a.test/robots.txt is larger than 5 MB');
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
  });
});
