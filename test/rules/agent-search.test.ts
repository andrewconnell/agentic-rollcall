import { describe, expect, it } from 'vitest';
import { context, HUGE, SITE, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { CHECKS } from '../../src/rules/index.ts';

const home = (title: string) => ({ body: `<!doctype html><head><title>${title}</title></head>`, type: 'text/html' });
const at = (word: string) => `https://a.test/.well-known/search?q=${word}`;

function run(answer: Canned, title = 'Garden notes', word = 'garden', front: Canned = home(title)) {
  const { ctx, asked } = context({ [SITE]: front, [at(word)]: answer });
  const check = CHECKS.get('agent-search')!;
  if (check.judges !== 'site') throw new Error('no site check');
  return { asked, finding: check.run(ctx) };
}

describe('agent-search', () => {
  it.each([
    ['A walk in the Überblick &amp; more', '%C3%BCberblick'],
    ['Cats and dogs: tips', 'cats'],
    ['Go to it, now!', 'about'],
    ['', 'about'],
    ['<b>', 'about'],
  ])('searches for the longest word of the title %j', async (title, word) => {
    const { asked, finding } = run({ body: 'https://a.test/x' }, title, word);
    await expect(finding).resolves.toMatchObject({ status: 'pass' });
    expect(asked).toEqual([SITE, at(word)]);
  });

  it('searches for about on a home page without a title', async () => {
    const front = { body: '<!doctype html><p>Hello</p>', type: 'text/html' };
    await expect(run({ body: 'https://a.test/x' }, '', 'about', front).finding).resolves.toMatchObject({
      status: 'pass',
    });
  });

  it.each([
    '{"results":[{"url":"https://a.test/x"}]}', '{"url":"http:\\/\\/a.test\\/x"}', '- [Beds](/beds/)',
  ])('passes results that name a page: %s', async (body) => {
    await expect(run({ body }).finding).resolves.toEqual({
      status: 'pass', message: `${at('garden')} answers with pages`,
    });
  });

  it.each(['', '{"results":[]}', 'https://', ']('])('warns about an answer that names none: %j', async (body) => {
    await expect(run({ body }).finding).resolves.toEqual({
      status: 'warn', message: `${at('garden')} answers, but names no page`,
    });
  });

  it.each([400, 401, 403, 405])('warns about a %i', async (status) => {
    await expect(run({ status }).finding).resolves.toEqual({
      status: 'warn', message: `${at('garden')} answered ${status}: something is there, but it gave no results`,
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ status: 410 }, 'answered 410'],
    [{ status: 201 }, 'answered 201'],
    [{ body: '<html><a href="https://a.test/x">x</a></html>', type: 'text/html' }, 'answered with an HTML page'],
  ])('fails %o', async (answer, why) => {
    await expect(run(answer).finding).resolves.toEqual({ status: 'fail', message: `${at('garden')} ${why}` });
  });

  it('fails a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('agent-search', ['/.well-known/search?q=application'])).resolves.toEqual({
      status: 'fail', message: `${at('application')} answered with an HTML page`,
    });
  });

  it('reads 5 MB of brackets without stalling', async () => {
    const started = Date.now();
    await expect(run({ body: ']('.repeat(2_500_000) }).finding).resolves.toMatchObject({ status: 'warn' });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('cannot judge a busy server, a failed request, a large answer or an unread home page', async () => {
    await expect(run({ status: 503 }).finding).rejects.toThrow(`${at('garden')} answered 503`);
    await expect(run(new Error('reset')).finding).rejects.toThrow('reset');
    await expect(run(HUGE).finding).rejects.toThrow('is larger than 5 MB');
    await expect(run({}, '', 'about', { status: 503 }).finding).rejects.toThrow(`${SITE} answered 503`);
  });
});
