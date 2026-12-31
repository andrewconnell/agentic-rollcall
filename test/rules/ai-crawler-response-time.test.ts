import { describe, expect, it } from 'vitest';
import type { Finding } from '../../src/own/check.ts';
import { CHECKS } from '../../src/rules/index.ts';
import { context, SITE, type Answer, type Canned, type Sent } from './context.ts';

const RULE = 'ai-crawler-response-time';
const A = 'https://a.test/a';
const ROBOTS = 'https://a.test/robots.txt';
const B = 'https://a.test/b';
const MEASURED = 'as measured from the machine of this scan';

async function run(files: Record<string, Canned>, pages = Object.keys(files)): Promise<{ finding: Finding; asked: string[]; sent: Sent[] }> {
  const check = CHECKS.get(RULE);
  if (check?.judges !== 'site') throw new Error('no site check');
  const { ctx, asked, sent } = context(files, pages);
  const finding = await check.run(ctx);
  // robots.txt is asked for first
  expect(asked[0]).toBe(ROBOTS);
  return { finding, asked: asked.slice(1), sent: sent.slice(1) };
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
    expect(asked).toEqual([A, B]);
    const mixed = await run({ [A]: { status: 403 }, [B]: {} });
    expect(mixed.finding).toMatchObject({ status: 'pass', message: expect.stringContaining('1 of 1 tested pages') });
  });

  it.each(['/login?next=%2Fa', 'https://sso.test/authorize?client_id=1', '/logout', '/cart/add'])(
    'does not time a page that leads to a sign-in or an act, nor follow it there: %s', async (to) => {
      const { finding, asked } = await run({ [A]: { to } }, [A]);
      expect(finding).toEqual({ status: 'skip', message: 'none of the 1 tested pages answered GPTBot with a page' });
      expect(asked).toEqual([A]);
    });

  it.each(['http://10.0.0.5/', 'https://b.test/', 'https://www.a.test/a', 'http://a.test/a', 'mailto:a@a.test'])(
    'follows no redirect off the site: %s', async (to) => {
      const { finding, asked } = await run({ [A]: { to } }, [A]);
      expect(finding.status).toBe('skip');
      expect(asked).toEqual([A]);
    });

  it('follows 2 redirects on the site, and times the last answer', async () => {
    const hop = (to: string): Answer => ({ to, wait: 5000 });
    const two = await run({ [A]: hop('/a2'), '/a2': hop('/a2/'), '/a2/': { wait: 30 } }, [A]);
    expect(two.finding).toMatchObject({ status: 'pass', message: expect.stringContaining(`${A} with 30 ms`) });
    const three = await run({ [A]: hop('/1'), '/1': hop('/2'), '/2': hop('/3'), '/3': {} }, [A]);
    expect(three.finding.status).toBe('skip');
    expect(three.asked).toEqual([A, `${SITE}1`, `${SITE}2`]);
  });

  it('follows a redirect that only adds a closing slash to a sign-in page of the run', async () => {
    const { finding } = await run({ '/login': { to: '/login/' }, '/login/': {} }, [`${SITE}login`]);
    expect(finding.status).toBe('pass');
  });

  it('does not time a redirect that names no address', async () => {
    expect((await run({ [A]: { status: 302 } })).finding.status).toBe('skip');
  });

  it('does not time a page that robots.txt keeps the crawler from, nor one that leads there', async () => {
    const closed: Canned = { body: 'User-agent: GPTBot\nDisallow: /a\nDisallow: /*?q=' };
    const some = await run({ '/robots.txt': closed, [A]: { wait: 9000 }, [B]: { wait: 5 } }, [A, B]);
    expect(some.finding).toMatchObject({ status: 'pass', message: expect.stringContaining('1 of 1 tested pages') });
    expect(some.asked).toEqual([B]);
    const none = await run({ '/robots.txt': closed, [A]: { wait: 9000 } }, [A, `${B}?q=1`]);
    expect(none.finding).toEqual({ status: 'skip', message: `${ROBOTS} does not allow GPTBot to fetch any of the 2 tested pages` });
    expect(none.asked).toEqual([]);
    const leads = await run({ '/robots.txt': closed, [B]: { to: '/a' }, [A]: { wait: 9000 } }, [B]);
    expect(leads.finding.status).toBe('skip');
    expect(leads.asked).toEqual([B]);
  });

  it('sends at most 45 requests, and 56 with those of bot-http-access', async () => {
    const pages = Array.from({ length: 5 }, (_, index) => `${SITE}p${index}`);
    const files = Object.fromEntries(pages.flatMap((url) => [
      [url, { to: `${url}/1` }], [`${url}/1`, { to: `${url}/2` }], [`${url}/2`, { wait: 9000 }],
    ]));
    expect((await run(files, pages)).asked).toHaveLength(45);
    const home = Object.fromEntries(Array.from({ length: 11 }, (_, index) => [index === 0 ? '/' : `/h${index}`, { to: `/h${index + 1}` }]));
    const { ctx, sent } = context({ ...files, ...home }, pages);
    await Promise.allSettled(['bot-http-access', RULE].map((rule) => {
      const check = CHECKS.get(rule)!;
      return check.judges === 'site' ? check.run(ctx) : null;
    }));
    expect(sent.filter(({ headers }) => headers['user-agent'] === 'GPTBot')).toHaveLength(56);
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
    expect(asked.filter((url) => url !== ROBOTS)).toEqual([SITE, SITE]);
    const quick = context({ '/': {} });
    await Promise.all([access.run(quick.ctx), check.run(quick.ctx)]);
    expect(quick.asked.filter((url) => url !== ROBOTS)).toEqual([SITE]);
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
