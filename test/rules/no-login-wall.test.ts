import { describe, expect, it } from 'vitest';
import { judgePage, judgeUnread, SITE } from './context.ts';

const URL_OF = `${SITE}page`;
const FORM = '<body><form><input type=password></form></body>';
const run = (html: string, over = {}, url = URL_OF) =>
  judgePage('no-login-wall', html, {}, { url, response: over });
const to = (finalUrl: string) => ({ finalUrl, redirects: [{ from: URL_OF, to: finalUrl, status: 302 }] });

describe('no-login-wall', () => {
  it('passes a page that opens', async () => {
    await expect(run('<p>text</p>')).resolves.toEqual({ status: 'pass', message: `${URL_OF} opens without a login` });
  });

  it('warns when a login is only likely', async () => {
    await expect(run(FORM)).resolves.toMatchObject({ status: 'warn' });
  });

  it('fails a redirect to a sign-in page, and says where it went', async () => {
    await expect(run(FORM, to(`${SITE}login`))).resolves.toEqual({
      status: 'fail', message: `${URL_OF} redirects to ${SITE}login, a sign-in page`,
    });
  });

  it.each<[string, boolean, string | null]>([
    [`${SITE}login`, true, 'fail'], ['https://sso.b.test/', true, 'fail'], ['https://b.test/x?client_id=1', true, 'fail'],
    // a word or a parameter that another page can have too
    [`${SITE}docs/auth/overview`, true, 'warn'], [`${SITE}?state=ca`, true, 'warn'], [`${SITE}cart`, false, null],
  ])('judges a redirect that was not followed: %s', async (next, signIn, status) => {
    const found = await judgeUnread('no-login-wall', { url: URL_OF, status: 302, unfollowed: { to: next, signIn, why: '' } });
    expect(found).toEqual(status === null ? null : { status, message: `${URL_OF} redirects to ${next}, a sign-in address` });
  });

  it('skips a sign-in page in the list', async () => {
    await expect(run(FORM, {}, `${SITE}login`)).resolves.toMatchObject({ status: 'skip' });
  });

  it('judges a 401 and a 403', async () => {
    await expect(judgeUnread('no-login-wall', { url: URL_OF, status: 401 })).resolves.toMatchObject({ status: 'fail' });
    await expect(judgeUnread('no-login-wall', { url: URL_OF, status: 403 })).resolves.toMatchObject({ status: 'warn' });
  });

  it('judges a redirect to another origin by the page it ends on', async () => {
    const answer = { url: URL_OF, ...to('https://b.test/start') };
    await expect(judgeUnread('no-login-wall', { ...answer, body: `<!doctype html>${FORM}` }))
      .resolves.toMatchObject({ status: 'warn' });
    await expect(judgeUnread('no-login-wall', { url: URL_OF, ...to('https://login.b.test/') }))
      .resolves.toMatchObject({ status: 'fail' });
    await expect(judgeUnread('no-login-wall', { ...answer, body: 'plain text' })).resolves.toBeNull();
  });

  it('leaves any other unread answer to the engine', async () => {
    await expect(judgeUnread('no-login-wall', { url: URL_OF, status: 404 })).resolves.toBeNull();
  });
});
