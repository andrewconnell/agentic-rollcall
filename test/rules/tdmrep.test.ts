import { describe, expect, it } from 'vitest';
import { context, HUGE, judge, SITE, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { CHECKS } from '../../src/rules/index.ts';

const PATH = '/.well-known/tdmrep.json';
const URL_ = 'https://a.test/.well-known/tdmrep.json';
const run = (file: Canned, home: Canned = { body: '<!doctype html><title>A</title>', type: 'text/html' }) =>
  judge('tdmrep', { [PATH]: file, [SITE]: home });
const json = (value: unknown) => ({ body: JSON.stringify(value), type: 'application/json' });
const page = (head: string) => ({ body: `<!doctype html><head>${head}</head>`, type: 'text/html' });

describe('tdmrep', () => {
  it.each([0, 1])('passes a file that reserves %i, and asks for no home page', async (reservation) => {
    const { ctx, asked } = context({ [PATH]: json([{ location: '/', 'tdm-reservation': reservation }]) });
    const check = CHECKS.get('tdmrep')!;
    if (check.judges !== 'site') throw new Error('no site check');
    await expect(check.run(ctx)).resolves.toEqual({ status: 'pass', message: `${URL_} declares 1 location` });
    expect(asked).toEqual([URL_]);
  });

  it('counts the locations', async () => {
    const entry = { location: '/', 'tdm-reservation': 1 };
    await expect(run(json([entry, entry]))).resolves.toMatchObject({ message: `${URL_} declares 2 locations` });
  });

  it.each([
    [[], 'is an empty array'],
    [{ location: '/' }, 'is not a JSON array'],
    [['/'], 'entry 1 is not an object'],
    [[{ location: '/', 'tdm-reservation': 1 }, { 'tdm-reservation': 1 }], 'entry 2 has no string location'],
    [[{ location: '/' }], 'entry 1 has no tdm-reservation of 0 or 1'],
    [[{ location: '/', 'tdm-reservation': 2 }], 'entry 1 has no tdm-reservation of 0 or 1'],
    [[{ location: '/', 'tdm-reservation': '1' }], 'entry 1 writes tdm-reservation as a string, not a number'],
  ])('warns about %j', async (value, why) => {
    await expect(run(json(value))).resolves.toEqual({
      status: 'warn', message: expect.stringContaining(why),
    });
  });

  it.each([
    [{ status: 404 }, 'answered 404'],
    [page(''), 'is HTML, not a text file'],
    [{ body: 'reserved' }, 'is not JSON'],
  ])('fails without a file and a declaration: %o', async (file, why) => {
    await expect(run(file)).resolves.toEqual({
      status: 'fail', message: `no reservation: ${URL_} ${why}, and the home page declares none`,
    });
  });

  it.each(['0', '1'])('passes a home page whose header says %s', async (value) => {
    await expect(run({ status: 404 }, { ...page(''), headers: { 'TDM-Reservation': value } })).resolves.toEqual({
      status: 'pass', message: `the home page declares tdm-reservation ${value} in a response header`,
    });
  });

  it.each(['0', '1'])('passes a home page whose meta element says %s', async (value) => {
    await expect(run(json([]), page(`<meta name="TDM-Reservation" content=" ${value} ">`))).resolves.toEqual({
      status: 'pass', message: `the home page declares tdm-reservation ${value} in a <meta> element`,
    });
  });

  it('takes no other value for a declaration', async () => {
    const home = { ...page('<meta name="tdm-reservation" content="yes"><meta name="tdm-reservation">'),
      headers: { 'tdm-reservation': '2' } };
    await expect(run({ status: 404 }, home)).resolves.toMatchObject({ status: 'fail' });
  });

  it('fails a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('tdmrep', [PATH])).resolves.toMatchObject({ status: 'fail' });
  });

  it('cannot judge a busy server, a failed request, a large file or an unread home page', async () => {
    await expect(run({ status: 503 })).rejects.toThrow(`${URL_} answered 503`);
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
    await expect(run(HUGE)).rejects.toThrow('is larger than 5 MB');
    await expect(run({ status: 404 }, { status: 503 })).rejects.toThrow(`${SITE} answered 503`);
    await expect(run(json([]), new Error('reset'))).rejects.toThrow('reset');
  });
});
