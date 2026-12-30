import { describe, expect, it } from 'vitest';
import { context, judge, SITE } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const PLAIN = 'http://a.test/';
const run = (files: Parameters<typeof judge>[1], site?: string) => judge('https', files, site);

describe('https', () => {
  it('passes when the http: form redirects to https: on the same host', async () => {
    await expect(run({ [SITE]: {}, [PLAIN]: { to: SITE } })).resolves.toEqual({
      status: 'pass', message: `${PLAIN} redirected to ${SITE}`,
    });
  });

  it.each([
    ['is served as it is', {}, `${PLAIN} answered 200 without redirecting to https: on the same host`],
    ['redirects to another host', { to: 'https://b.test/' },
      `${PLAIN} redirected to https://b.test/, not to https: on the same host`],
    ['redirects but stays on http:', { to: '/home' },
      `${PLAIN} redirected to http://a.test/home, not to https: on the same host`],
  ])('warns when the http: form %s', async (_, plain, message) => {
    await expect(run({ [SITE]: {}, [PLAIN]: plain })).resolves.toEqual({ status: 'warn', message });
  });

  it('warns when the http: form does not answer', async () => {
    await expect(run({ [SITE]: {}, [PLAIN]: new Error('refused') })).resolves.toEqual({
      status: 'warn', message: `${PLAIN} did not answer: refused`,
    });
  });

  it('fails an http: site without a request', async () => {
    const { ctx, asked } = context({});
    const check = CHECKS.get('https')!;
    if (check.judges !== 'site') throw new Error('not a site check');
    await expect(check.run({ ...ctx, site: PLAIN })).resolves.toEqual({
      status: 'fail', message: `the site is ${PLAIN}, which is not encrypted`,
    });
    expect(asked).toEqual([]);
  });

  it('fails a home page that redirects to http:', async () => {
    await expect(run({ [SITE]: { to: PLAIN }, [PLAIN]: {} })).resolves.toEqual({
      status: 'fail', message: `${SITE} redirected to ${PLAIN}, which is not encrypted`,
    });
  });

  it('cannot judge a site whose https: form is rejected, as with a bad certificate', async () => {
    await expect(run({ [SITE]: new Error('certificate has expired'), [PLAIN]: { to: SITE } }))
      .rejects.toThrow('certificate has expired');
  });
});
