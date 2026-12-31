import { describe, expect, it } from 'vitest';
import { context, HUGE, judge, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { CHECKS } from '../../src/rules/index.ts';

const PATH = '/ask?query=What%20is%20this%20site%20about%3F&streaming=false&mode=list';
const URL_ = `https://a.test${PATH}`;
const run = (answer: Canned) => judge('nlweb-ask', { [PATH]: answer });
const json = (value: unknown, status = 200) => ({ body: JSON.stringify(value), type: 'application/json', status });

describe('nlweb-ask', () => {
  it('asks one question, for JSON', async () => {
    let accept: string | null = null;
    const { ctx, asked } = context({
      [PATH]: (_, headers) => { accept = headers.get('accept'); return json({ results: [] }); },
    });
    const check = CHECKS.get('nlweb-ask')!;
    if (check.judges !== 'site') throw new Error('no site check');
    await check.run(ctx);
    expect(asked).toEqual([URL_]);
    expect(accept).toBe('application/json');
  });

  it.each([
    json({ results: [] }),
    json({ query_id: 'q1' }),
    { body: 'event: a\r\ndata: {}\r\n\r\n', type: 'text/event-stream; charset=utf-8' },
  ])('passes an NLWeb answer: %o', async (answer) => {
    await expect(run(answer)).resolves.toEqual({ status: 'pass', message: `${URL_} answers the question` });
  });

  it.each([json({ results: {} }), json([]), json(null), json('yes')])('warns about other JSON: %o', async (answer) => {
    await expect(run(answer)).resolves.toEqual({
      status: 'warn', message: `${URL_} answered JSON without results or a query_id`,
    });
  });

  it.each([400, 401, 403, 405])('warns about a %i', async (status) => {
    await expect(run(json({ error: 'key' }, status))).resolves.toEqual({
      status: 'warn', message: `${URL_} answered ${status}: something is there, but it gave no answer`,
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [{ status: 201, body: '{"results":[]}' }, 'answered 201'],
    [{ status: 403, body: '<html></html>', type: 'text/html' }, 'answered 403 with an HTML page'],
    [{ body: '<!doctype html>', type: 'text/html' }, 'answered 200 with an HTML page'],
    [{ body: 'hello' }, 'answered 200 with no NLWeb answer'],
    [{ body: ': ping\n', type: 'text/event-stream' }, 'answered 200 with no NLWeb answer'],
  ])('fails %o', async (answer, why) => {
    await expect(run(answer)).resolves.toEqual({ status: 'fail', message: `${URL_} ${why}` });
  });

  it('fails a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('nlweb-ask', [PATH])).resolves.toMatchObject({ status: 'fail' });
  });

  it('cannot judge a busy server, a failed request or a large answer', async () => {
    await expect(run({ status: 429 })).rejects.toThrow(`${URL_} answered 429`);
    await expect(run({ status: 503 })).rejects.toThrow(`${URL_} answered 503`);
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
    await expect(run(HUGE)).rejects.toThrow('is larger than 5 MB');
  });
});
