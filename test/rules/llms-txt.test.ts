import { describe, expect, it } from 'vitest';
import { HUGE, judge } from './context.ts';

const run = (answer: Parameters<typeof judge>[1][string]) => judge('llms-txt', { '/llms.txt': answer });

describe('llms-txt', () => {
  it('passes a text file', async () => {
    await expect(run({ body: '# A' })).resolves.toEqual({
      status: 'pass', message: 'https://a.test/llms.txt is served',
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ status: 403 }, 'answered 403'],
    [{ body: '<head>', type: 'text/html' }, 'is HTML, not a text file'],
    [{ body: '<html></html>' }, 'is HTML, not a text file'],
    [{ body: ' \n ' }, 'is empty'],
  ])('fails %o', async (answer, why) => {
    await expect(run(answer)).resolves.toEqual({ status: 'fail', message: `https://a.test/llms.txt ${why}` });
  });

  it('reads a text file that is labelled HTML', async () => {
    await expect(run({ body: '# A', type: 'text/html' })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([429, 500, 503])('cannot judge a site that answers %i', async (status) => {
    await expect(run({ status })).rejects.toThrow(`https://a.test/llms.txt answered ${status}`);
  });

  it('cannot judge a file over 5 MB or a failed request', async () => {
    await expect(run(HUGE)).rejects.toThrow('https://a.test/llms.txt is larger than 5 MB');
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
  });
});
