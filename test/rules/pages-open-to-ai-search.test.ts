import { describe, expect, it } from 'vitest';
import { parseHtml, type Finding } from '../../src/own/check.ts';
import { ANSWERING_CRAWLERS, TRAINING_CRAWLERS } from '../../src/own/robots.ts';
import { CHECKS } from '../../src/rules/index.ts';
import { context, judgePage, type Canned } from './context.ts';

const RULE = 'pages-open-to-ai-search';
const ROBOTS = 'https://a.test/robots.txt';
const POST = 'https://a.test/blog/post';

const groupOf = (agents: readonly string[], ...lines: string[]): string =>
  [...agents.map((agent) => `User-agent: ${agent}`), ...lines, ''].join('\n');
const robots = (body: string): Canned => ({ body });
const run = (body: string, url = POST, html = '<p>a</p>'): Promise<Finding> =>
  judgePage(RULE, html, {}, { files: { '/robots.txt': robots(body) }, url });

const SHOWN = 'OAI-SearchBot, ChatGPT-User, Claude-User, Claude-SearchBot, PerplexityBot and 1 more';

describe(RULE, () => {
  it('passes a page that each crawler may fetch', async () => {
    await expect(run('User-agent: *\nDisallow: /admin')).resolves.toEqual({
      status: 'pass', message: `${ROBOTS} allows ${SHOWN} to fetch /blog/post`,
    });
  });

  it('fails a page that only the crawlers of AI search are kept from', async () => {
    await expect(run(groupOf(ANSWERING_CRAWLERS, 'Disallow: /blog'))).resolves.toEqual({
      status: 'fail', message: `${ROBOTS} does not allow ${SHOWN} to fetch /blog/post, and allows Googlebot`,
    });
  });

  it('does not judge a page that Googlebot is kept from too', async () => {
    await expect(run('User-agent: *\nDisallow: /cart', 'https://a.test/cart')).resolves.toEqual({
      status: 'skip', message: `search engines may not fetch this address either: ${ROBOTS} does not allow ${SHOWN} to fetch /cart, nor Googlebot`,
    });
    const named = groupOf([...ANSWERING_CRAWLERS, 'Googlebot'], 'Disallow: /cart');
    await expect(run(named, 'https://a.test/cart')).resolves.toMatchObject({ status: 'skip' });
    // one that is let in does not make it a page for search
    const one = 'User-agent: *\nDisallow: /cart\nUser-agent: PerplexityBot\nDisallow: /x\n';
    await expect(run(one, 'https://a.test/cart')).resolves.toMatchObject({ status: 'skip' });
  });

  const EVERYONE = 'User-agent: *\nDisallow: /cart\n';
  it.each([
    ['other rules', 'User-agent: Googlebot\nDisallow: /ads/\n'],
    ['an empty rule', 'User-agent: Googlebot\nDisallow:\n'],
  ])('only warns for a rule for every crawler when the group of Googlebot has %s', async (_name, google) => {
    for (const body of [EVERYONE + google, google + EVERYONE]) {
      await expect(run(body, 'https://a.test/cart')).resolves.toEqual({
        status: 'warn',
        message: `${ROBOTS} does not allow ${SHOWN} to fetch /cart by its rules for every crawler, and allows Googlebot`,
      });
    }
  });

  // a delay is no rule that ends a list of crawlers, so before `*` it puts them in one group
  it.each(['Googlebot', 'PerplexityBot'])('does not fail when a group for %s has only a delay, in either order', async (agent) => {
    const delay = `User-agent: ${agent}\nCrawl-delay: 5\n`;
    const google = agent === 'Googlebot' ? '' : 'User-agent: Googlebot\nDisallow: /ads/\n';
    await expect(run(EVERYONE + google + delay, 'https://a.test/cart')).resolves.toMatchObject({ status: 'warn' });
    // then the rule for every crawler is also the one of Googlebot
    const first = agent === 'Googlebot' ? 'skip' : 'warn';
    await expect(run(delay + EVERYONE + google, 'https://a.test/cart')).resolves.toMatchObject({ status: first });
  });

  it('fails when a group names one of the crawlers that it keeps out, in either order', async () => {
    const everyone = 'User-agent: *\nDisallow: /admin\n';
    const named = groupOf(ANSWERING_CRAWLERS, 'Disallow: /cart');
    for (const body of [everyone + named, named + everyone]) {
      await expect(run(body, 'https://a.test/cart')).resolves.toMatchObject({ status: 'fail' });
    }
  });

  // a named group does not inherit the rules for `*`, so a careful owner repeats them
  it.each([[['PerplexityBot']], [ANSWERING_CRAWLERS]])('only warns when a group for %s repeats a rule for every crawler, in either order', async (agents) => {
    const google = 'User-agent: Googlebot\nDisallow: /ads/\n';
    const named = groupOf(agents, 'Disallow: /cart');
    for (const body of [EVERYONE + google + named, named + google + EVERYONE]) {
      await expect(run(body, 'https://a.test/cart')).resolves.toEqual({
        status: 'warn',
        message: `${ROBOTS} does not allow ${SHOWN} to fetch /cart by its rules for every crawler, and allows Googlebot`,
      });
    }
  });

  it('warns when some may fetch the page', async () => {
    await expect(run(groupOf(['PerplexityBot', 'Claude-User'], 'Disallow: /blog'))).resolves.toEqual({
      status: 'warn',
      message: `${ROBOTS} does not allow Claude-User, PerplexityBot to fetch /blog/post, and allows `
        + 'OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Perplexity-User',
    });
  });

  it('passes a site that turns away training alone', async () => {
    await expect(run(groupOf(TRAINING_CRAWLERS, 'Disallow: /'))).resolves.toMatchObject({ status: 'pass' });
    await expect(run(groupOf(TRAINING_CRAWLERS, 'Disallow: /blog'))).resolves.toMatchObject({ status: 'pass' });
  });

  it('judges the page and not the root when only the root is open', async () => {
    const body = groupOf(ANSWERING_CRAWLERS, 'Allow: /$', 'Disallow: /');
    await expect(run(body)).resolves.toMatchObject({ status: 'fail' });
    await expect(run(body, 'https://a.test/')).resolves.toMatchObject({ status: 'pass' });
  });

  it('reads the query of the address after redirects, without the fragment', async () => {
    const body = groupOf(ANSWERING_CRAWLERS, 'Disallow: /*?sort=');
    await expect(run(body, 'https://a.test/shoes?sort=price')).resolves.toMatchObject({ status: 'fail' });
    await expect(run(body, 'https://a.test/shoes')).resolves.toMatchObject({ status: 'pass' });
    await expect(run(body, 'https://a.test/shoes#?sort=')).resolves.toMatchObject({ status: 'pass' });
    await expect(judgePage(RULE, '', {}, {
      files: { '/robots.txt': robots(groupOf(ANSWERING_CRAWLERS, 'Disallow: /new')) },
      url: 'https://a.test/old', response: { finalUrl: 'https://a.test/new' },
    })).resolves.toMatchObject({ status: 'fail' });
  });

  it('knows an address that robots.txt writes without escapes', async () => {
    const body = groupOf(ANSWERING_CRAWLERS, 'Allow: /$', 'Allow: /größe', 'Disallow: /');
    await expect(run(body, 'https://a.test/größe')).resolves.toMatchObject({ status: 'pass' });
  });

  it('leaves a site that is closed to all of them to the other rule', async () => {
    await expect(run(groupOf(ANSWERING_CRAWLERS, 'Disallow: /'))).resolves.toEqual({
      status: 'skip',
      message: `${ROBOTS} allows no AI search crawler to fetch /, which the rule ai-crawlers-allowed judges`,
    });
    await expect(run('User-agent: *\nDisallow: /')).resolves.toMatchObject({ status: 'skip' });
  });

  it('judges the crawlers that may fetch the root when another may not', async () => {
    const [first, ...others] = ANSWERING_CRAWLERS;
    const body = groupOf([first!], 'Disallow: /') + groupOf(others, 'Disallow: /blog');
    const { status, message } = await run(body);
    expect(status).toBe('fail');
    expect(message).not.toContain(first);
    await expect(run(groupOf([first!], 'Disallow: /'))).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    ['noindex', '<meta name="robots" content="noindex">', '<meta name="robots"> says noindex'],
    ['another canonical address', '<link rel="canonical" href="/b">', 'it names https://a.test/b as its canonical address'],
  ])('does not judge a page with %s, and asks nothing', async (_name, html, why) => {
    const check = CHECKS.get(RULE);
    if (check?.judges !== 'page') throw new Error('no page check');
    const { ctx, asked } = context({ '/robots.txt': robots(groupOf(ANSWERING_CRAWLERS, 'Disallow: /blog')) }, [POST]);
    const response = { ...await ctx.fetcher.get(POST), body: html };
    asked.length = 0;
    await expect(check.run({ url: POST, response, html: parseHtml(html) }, ctx)).resolves.toEqual({
      status: 'skip', message: `search engines are not asked to list this address: ${why}`,
    });
    expect(asked).toEqual([]);
  });

  it('judges a page whose canonical address differs only in how it is written', async () => {
    const html = '<link rel="canonical" href="http://www.a.test/blog/post/">';
    await expect(run(groupOf(ANSWERING_CRAWLERS, 'Disallow: /blog'), POST, html)).resolves.toMatchObject({ status: 'fail' });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ body: '<html>', type: 'text/html' }, 'is HTML, not a text file'],
  ])('passes with no robots.txt: %o', async (answer, why) => {
    await expect(judgePage(RULE, '', {}, { files: { '/robots.txt': answer } })).resolves.toEqual({
      status: 'pass', message: `no rule shuts a crawler out: ${ROBOTS} ${why}`,
    });
  });

  it('cannot judge when robots.txt cannot be read', async () => {
    await expect(judgePage(RULE, '', {}, { files: { '/robots.txt': { status: 503 } } }))
      .rejects.toThrow(`${ROBOTS} answered 503`);
  });

  it('asks for robots.txt once in a run', async () => {
    const check = CHECKS.get(RULE);
    if (check?.judges !== 'page') throw new Error('no page check');
    const { ctx, asked } = context({ '/robots.txt': robots('User-agent: *\nDisallow: /b') });
    for (const url of ['https://a.test/a', 'https://a.test/b']) {
      const response = await ctx.fetcher.get(url);
      await check.run({ url, response, html: parseHtml('') }, ctx);
    }
    expect(asked.filter((url) => url === ROBOTS)).toHaveLength(1);
  });

  it('cuts a long address', async () => {
    const { message } = await run('User-agent: *\nDisallow: /cart', `https://a.test/cart?${'x'.repeat(5000)}`);
    expect(message.length).toBeLessThan(500);
  });
});
