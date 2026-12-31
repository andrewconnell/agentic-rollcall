import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/rules/index.ts';
import { context, SITE, type Answer, type Canned } from './context.ts';

const urls = (count: number) => Array.from({ length: count }, (_, i) => `${SITE}p${i}`);
const CHALLENGE: Answer = { status: 403, headers: { 'cf-mitigated': 'challenge' } };

// answers each request for a page with the next of `answers`, then with 200
const inTurn = (...answers: Array<Answer | Error>): Canned => {
  let next = 0;
  return () => answers[next++] ?? {};
};

function run(files: Record<string, Canned>, pages = urls(1)) {
  const { ctx, asked } = context(files, pages);
  const check = CHECKS.get('no-bot-interference')!;
  if (check.judges !== 'site') throw new Error('not a site check');
  return { asked, finding: check.run(ctx) };
}
const once = (...answers: Array<Answer | Error>) => run({ '/p0': inTurn({}, ...answers) });

describe('no-bot-interference', () => {
  it('passes after 10 requests that are answered', async () => {
    const { finding, asked } = once();
    await expect(finding).resolves.toEqual({ status: 'pass', message: '10 repeated requests: all answered' });
    expect(asked).toEqual(Array<string>(11).fill(`${SITE}p0`));   // the first is the page checks' own
  });

  it('asks the first 10 pages only, in turn', async () => {
    const { finding, asked } = run(Object.fromEntries(urls(12).map((url) => [url, {}])), urls(12));
    await expect(finding).resolves.toMatchObject({ status: 'pass' });
    expect(asked).toEqual([...urls(10), ...urls(10)]);
  });

  it('starts again at the first of fewer pages, and leaves out one that cannot be read', async () => {
    const { finding, asked } = run({ '/p0': {}, '/p2': {} }, urls(3));
    await expect(finding).resolves.toMatchObject({ status: 'pass' });
    expect(asked.slice(3)).toEqual(Array.from({ length: 10 }, (_, i) => `${SITE}p${i % 2 === 0 ? 0 : 2}`));
  });

  it.each<[string, Record<string, Canned>]>([
    ['ends there', { '/p0': { to: 'https://b.test/x' }, 'https://b.test/x': CHALLENGE }],
    ['comes back', { '/p0': { to: 'https://b.test/x' }, 'https://b.test/x': { to: `${SITE}p1` }, '/p1': {} }],
  ])('repeats no request for a page that redirects to another host and %s', async (_name, files) => {
    const { finding, asked } = run(files);
    await expect(finding).resolves.toMatchObject({ status: 'skip' });
    expect(asked.filter((url) => url === 'https://b.test/x')).toHaveLength(1);
  });

  it('repeats a page that redirects on the site', async () => {
    await expect(run({ '/p0': { to: '/p1' }, '/p1': {} }).finding).resolves.toMatchObject({ status: 'pass' });
  });

  it('stops at the third refusal and fails', async () => {
    const { finding, asked } = once({ status: 403 }, CHALLENGE, { status: 403 }, { status: 403 });
    await expect(finding).resolves.toEqual({
      status: 'fail',
      message: `3 repeated requests: 1 challenged, 2 refused (403); ${SITE}p0 answered 403`,
    });
    expect(asked).toHaveLength(4);
  });

  it('warns for two refusals', async () => {
    await expect(once({ status: 403 }, { status: 403 }).finding).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('10 repeated requests: 2 refused (403)'),
    });
  });

  it('warns, and never fails, for 429 alone', async () => {
    const { finding, asked } = once({ status: 429 }, { status: 429 }, { status: 429 });
    await expect(finding).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('3 repeated requests: 3 rate limited (429)'),
    });
    expect(asked).toHaveLength(4);
  });

  it('fails three interferences of which one is a refusal', async () => {
    await expect(once({ status: 429 }, { status: 429 }, { status: 403 }).finding)
      .resolves.toMatchObject({ status: 'fail' });
  });

  it('knows a challenge that comes with a 503', async () => {
    await expect(once({ ...CHALLENGE, status: 503 }).finding).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('1 challenged'),
    });
  });

  it('warns and stops at the second request without an answer', async () => {
    const { finding, asked } = once(new Error('reset'), { status: 500 });
    await expect(finding).resolves.toEqual({
      status: 'warn', message: `2 repeated requests: 2 without an answer; ${SITE}p0: reset`,
    });
    expect(asked).toHaveLength(3);
  });

  it('cannot judge by one request without an answer', async () => {
    await expect(once(new Error('reset')).finding).rejects.toThrow(`${SITE}p0: reset`);
  });

  it('warns for one request without an answer beside a refusal', async () => {
    await expect(once(new Error('reset'), { status: 403 }).finding).resolves.toMatchObject({ status: 'warn' });
  });

  it('takes another status for an answer', async () => {
    await expect(once({ status: 404 }).finding).resolves.toMatchObject({ status: 'pass' });
  });

  it('counts a page that is challenged at first, and asks it again', async () => {
    const { finding } = run({ '/p0': inTurn(CHALLENGE) });
    await expect(finding).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('10 repeated requests: 1 challenged'),
    });
  });

  it('makes no request of its own when three pages are challenged at first', async () => {
    const { finding, asked } = run(Object.fromEntries(urls(4).map((url) => [url, CHALLENGE])), urls(4));
    await expect(finding).resolves.toMatchObject({
      status: 'fail', message: expect.stringContaining('0 repeated requests: 3 challenged'),
    });
    expect(asked).toHaveLength(3);
  });

  it.each([{ status: 403 }, { status: 429 }, new Error('reset')])(
    'skips when no page can be read at first (%o)', async (answer) => {
      const { finding, asked } = run({ '/p0': answer as Canned });
      await expect(finding).resolves.toEqual({
        status: 'skip', message: `no page of 1 on ${SITE} could be read, and no challenge was seen`,
      });
      expect(asked).toHaveLength(1);
    });
});
