import { describe, expect, it } from 'vitest';
import { context, judge, SITE } from './context.ts';
import { CHECKS } from '../../src/rules/index.ts';

const PLAIN = 'http://a.test/';
const run = (files: Parameters<typeof judge>[1], site?: string) => judge('https', files, site);

describe('https', () => {
  it.each([SITE, 'https://www.a.test/'])('passes when the http: form redirects to %s', async (to) => {
    await expect(run({ [SITE]: {}, [PLAIN]: { to }, [to]: {} })).resolves.toEqual({
      status: 'pass', message: `${PLAIN} redirected to ${to}`,
    });
  });

  it.each([
    ['is served as it is', {}, `${PLAIN} answered 200 without redirecting to https:`],
    ['redirects but stays on http:', { to: '/home' },
      `${PLAIN} redirected to http://a.test/home, not to https:`],
  ])('warns when the http: form %s', async (_, plain, message) => {
    await expect(run({ [SITE]: {}, [PLAIN]: plain })).resolves.toEqual({ status: 'warn', message });
  });

  it('warns when the http: form does not answer, and says why', async () => {
    const error = new TypeError('fetch failed', { cause: new Error('connect ECONNREFUSED') });
    await expect(run({ [SITE]: {}, [PLAIN]: error })).resolves.toEqual({
      status: 'warn', message: `${PLAIN} did not answer: fetch failed: connect ECONNREFUSED`,
    });
  });

  it('takes a redirect of the http: form to a private address as no answer', async () => {
    await expect(run({ [SITE]: {}, [PLAIN]: { to: 'http://192.168.0.1/' } })).resolves.toEqual({
      status: 'warn', message: `${PLAIN} did not answer: a private or local address is not asked`,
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

  it('goes by where a redirect to a sign-in leads, without asking there', async () => {
    await expect(run({ [SITE]: {}, [PLAIN]: { to: `${SITE}login` } })).resolves.toEqual({
      status: 'pass', message: `${PLAIN} redirected to ${SITE}login`,
    });
    await expect(run({ [SITE]: { to: `${PLAIN}login` } })).resolves.toMatchObject({ status: 'fail', message: expect.stringContaining('not encrypted') });
  });

  it('fails a home page that redirects to http:', async () => {
    await expect(run({ [SITE]: { to: PLAIN }, [PLAIN]: {} })).resolves.toEqual({
      status: 'fail', message: `${SITE} redirected to ${PLAIN}, which is not encrypted`,
    });
  });

  const rejected = (code: string) =>
    new TypeError('fetch failed', { cause: Object.assign(new Error(code), { code }) });

  it.each([
    'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
    'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID',
  ])('fails a certificate that is rejected with %s', async (code) => {
    await expect(run({ [SITE]: rejected(code) })).resolves.toEqual({
      status: 'fail', message: `the certificate met on the way to ${SITE} is not accepted: ${code}`,
    });
  });

  it.each([
    rejected('ECONNRESET'), new TypeError('fetch failed'),
    new TypeError('fetch failed', { cause: new Error('no code') }), new Error('fetch failed', { cause: null }),
  ])('cannot judge a site whose request is rejected for another reason', async (error) => {
    await expect(run({ [SITE]: error })).rejects.toBe(error);
  });
});
