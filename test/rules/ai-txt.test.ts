import { describe, expect, it } from 'vitest';
import { context, HUGE, judge, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { CHECKS } from '../../src/rules/index.ts';

const ROOT = 'https://a.test/ai.txt';
const KNOWN = 'https://a.test/.well-known/ai.txt';
const run = (root: Canned, known: Canned = { status: 404 }) =>
  judge('ai-txt', { '/ai.txt': root, '/.well-known/ai.txt': known });
const policy = { body: '# policy\nUser-Agent: *\nDisallow: *.jpg' };

describe('ai-txt', () => {
  it('passes a policy, and asks for no second file', async () => {
    const { ctx, asked } = context({ '/ai.txt': policy });
    const check = CHECKS.get('ai-txt')!;
    if (check.judges !== 'site') throw new Error('no site check');
    await expect(check.run(ctx)).resolves.toEqual({ status: 'pass', message: `${ROOT} states a policy` });
    expect(asked).toEqual([ROOT]);
  });

  it.each([
    [{ status: 404 }], [{ status: 503 }], [{ body: ' \n' }], [{ body: '<html></html>', type: 'text/html' }],
  ])('passes a policy at the well-known address after %o', async (root) => {
    await expect(run(root, policy)).resolves.toEqual({ status: 'pass', message: `${KNOWN} states a policy` });
  });

  it.each(['We allow no training.', 'key:\n: value', '# a: b'])('warns about %j', async (body) => {
    await expect(run({ body })).resolves.toEqual({
      status: 'warn', message: `${ROOT} has no "key: value" line`,
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ body: '<head>', type: 'text/html' }, 'is HTML, not a text file'],
    [{ body: '  ' }, 'is empty'],
  ])('fails when neither address has a text file: %o', async (answer, why) => {
    await expect(run(answer, answer)).resolves.toEqual({
      status: 'fail', message: `no policy: ${ROOT} ${why}; ${KNOWN} ${why}`,
    });
  });

  it('fails a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('ai-txt', ['/ai.txt', '/.well-known/ai.txt'])).resolves.toMatchObject({ status: 'fail' });
  });

  it('cannot judge when one answer says nothing and the other does not pass', async () => {
    await expect(run({ status: 503 })).rejects.toThrow(`${ROOT} answered 503`);
    await expect(run({ status: 404 }, { status: 429 })).rejects.toThrow(`${KNOWN} answered 429`);
    await expect(run({ status: 500 }, { body: 'no lines' })).rejects.toThrow(`${ROOT} answered 500`);
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
    await expect(run(HUGE)).rejects.toThrow(`${ROOT} is larger than 5 MB`);
    await expect(run({ status: 404 }, HUGE)).rejects.toThrow(`${KNOWN} is larger than 5 MB`);
  });
});
