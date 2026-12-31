import { describe, expect, it } from 'vitest';
import type { Finding } from '../../src/own/check.ts';
import { CHECKS } from '../../src/rules/index.ts';
import { context, SITE, type Answer, type Canned, type Sent } from './context.ts';

const RULE = 'ai-crawler-response-time';
const A = 'https://a.test/a';
const B = 'https://a.test/b';
const MEASURED = 'as measured from the machine of this scan';

async function run(files: Record<string, Canned>, pages = Object.keys(files)): Promise<{ finding: Finding; asked: string[]; sent: Sent[] }> {
  const check = CHECKS.get(RULE);
  if (check?.judges !== 'site') throw new Error('no site check');
  const { ctx, asked, sent } = context(files, pages);
  return { finding: await check.run(ctx), asked, sent };
}

// answers each request in turn, the last one for all that follow
function inTurn(...answers: Array<Answer | Error>): Canned {
  let next = 0;
  return () => answers[Math.min(next++, answers.length - 1)]!;
}

describe(RULE, () => {
  it('passes at 1800 ms and warns above', async () => {
    expect((await run({ [A]: { wait: 1800 } })).finding).toEqual({
      status: 'pass',
      message: `the answer to GPTBot began within 1800 ms on 1 of 1 tested pages, ${MEASURED}; the slowest was ${A} with 1800 ms`,
    });
    expect((await run({ [A]: { wait: 1801 }, [B]: { wait: 5 } })).finding).toEqual({
      status: 'warn',
      message: `the answer to GPTBot took more than 1800 ms to begin on 1 of 2 tested pages, ${MEASURED}; the slowest was ${A} with 1801 ms`,
    });
  });

  it('names the slowest page, in whole milliseconds', async () => {
    const { finding } = await run({ [A]: { wait: 2000 }, [B]: { wait: 3000.4 } });
    expect(finding.message).toContain(`on 2 of 2 tested pages`);
    expect(finding.message).toContain(`the slowest was ${B} with 3000 ms`);
  });

  it('takes the fastest of up to three tries, each a GET as GPTBot', async () => {
    const { finding, sent } = await run({ [A]: inTurn({ wait: 9000 }, { wait: 4000 }, { wait: 100 }) });
    expect(finding).toMatchObject({ status: 'pass', message: expect.stringContaining('with 100 ms') });
    expect(sent).toEqual(Array.from({ length: 3 }, () => ({
      url: A, method: 'GET', headers: { 'user-agent': 'GPTBot' }, body: null,
    })));
  });

  it('gives up after three tries, and keeps the fastest', async () => {
    const { finding, asked } = await run({ [A]: inTurn({ wait: 4000 }, { wait: 2000 }, { wait: 3000 }) });
    expect(finding).toMatchObject({ status: 'warn', message: expect.stringContaining('with 2000 ms') });
    expect(asked).toHaveLength(3);
  });

  it('asks a quick site once for each page, for 5 pages spread over the run', async () => {
    const pages = Array.from({ length: 12 }, (_, index) => `https://a.test/${index}`);
    const { asked } = await run(Object.fromEntries(pages.map((url) => [url, {}])));
    expect(asked).toEqual([0, 2, 4, 7, 9].map((index) => pages[index]));
  });

  it('passes over a page that refuses the crawler or leads to another origin', async () => {
    const elsewhere: Record<string, Canned> = { [B]: { to: 'https://b.test/' }, 'https://b.test/': { wait: 9000 } };
    const { finding, asked } = await run({ [A]: { status: 403, wait: 9000 }, ...elsewhere }, [A, B]);
    expect(finding).toEqual({ status: 'skip', message: 'none of the 2 tested pages answered GPTBot with a page' });
    expect(asked).toEqual([A, B, 'https://b.test/']);
    const mixed = await run({ [A]: { status: 403 }, [B]: {} });
    expect(mixed.finding).toMatchObject({ status: 'pass', message: expect.stringContaining('1 of 1 tested pages') });
  });

  it.each(['/login?next=%2Fa', 'https://sso.test/authorize?client_id=1', '/logout', '/cart/add'])(
    'does not time a page that leads to a sign-in or an act, nor follow it there: %s', async (to) => {
      const { finding, asked } = await run({ [A]: { to } }, [A]);
      expect(finding).toEqual({ status: 'skip', message: 'none of the 1 tested pages answered GPTBot with a page' });
      expect(asked).toEqual([A]);
    });

  it('follows no redirect to a private address', async () => {
    await expect(run({ [A]: { to: 'http://10.0.0.5/' } }, [A])).rejects.toThrow('a private or local address is not asked');
  });

  it('does not time a challenge, whatever its status', async () => {
    const challenge: Answer = { status: 202, headers: { 'cf-mitigated': 'challenge' } };
    const { finding, asked } = await run({ [A]: challenge });
    expect(finding).toEqual({ status: 'skip', message: 'none of the 1 tested pages answered GPTBot with a page' });
    expect(asked).toHaveLength(1);
    const later = await run({ [A]: inTurn({ wait: 4000 }, challenge) });
    expect(later.finding).toMatchObject({ status: 'warn', message: expect.stringContaining('with 4000 ms') });
  });

  it('shares its first request for the home page with bot-http-access', async () => {
    const check = CHECKS.get(RULE);
    const access = CHECKS.get('bot-http-access');
    if (check?.judges !== 'site' || access?.judges !== 'site') throw new Error('no site check');
    const { ctx, asked } = context({ '/': inTurn({ wait: 4000 }, { wait: 10 }) });
    const [, finding] = await Promise.all([access.run(ctx), check.run(ctx)]);
    expect(finding).toMatchObject({ status: 'pass', message: expect.stringContaining('with 10 ms') });
    expect(asked).toEqual([SITE, SITE]);
    const quick = context({ '/': {} });
    await Promise.all([access.run(quick.ctx), check.run(quick.ctx)]);
    expect(quick.asked).toEqual([SITE]);
  });

  it('does not take a quick refusal for a quick page', async () => {
    const { finding, asked } = await run({ [A]: inTurn({ wait: 4000 }, { status: 403 }) });
    expect(finding).toMatchObject({ status: 'warn', message: expect.stringContaining('with 4000 ms') });
    expect(asked).toHaveLength(2);
  });

  it('counts the time before a try that failed', async () => {
    for (const failed of [{ status: 503 }, { status: 429 }, new Error('reset')]) {
      const { finding, asked } = await run({ [A]: inTurn({ wait: 4000 }, failed) });
      expect(finding.status).toBe('warn');
      expect(finding.message).not.toContain('could not be read');
      expect(asked).toHaveLength(2);
    }
  });

  it('leaves out a page that could not be read, and says so', async () => {
    const { finding } = await run({ [A]: { status: 503 }, [B]: { wait: 20 } });
    expect(finding).toEqual({
      status: 'pass',
      message: `the answer to GPTBot began within 1800 ms on 1 of 1 tested pages, ${MEASURED}; the slowest was ${B} with 20 ms; `
        + `1 more could not be read: ${A} answered GPTBot with 503`,
    });
  });

  it('cannot judge when no page gave a time and one could not be read', async () => {
    await expect(run({ [A]: new Error('reset'), [B]: { status: 503 } })).rejects.toThrow('reset');
    await expect(run({ [A]: { status: 403 }, [B]: { status: 429 } })).rejects.toThrow(`${B} answered GPTBot with 429`);
  });
});
