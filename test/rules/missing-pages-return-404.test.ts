import { describe, expect, it } from 'vitest';
import { judge } from './context.ts';

const PATH = '/rollcall-missing-page-check-7f3a9c';
const run = (files: Parameters<typeof judge>[1]) => judge('missing-pages-return-404', files);

describe('missing-pages-return-404', () => {
  it.each([404, 410])('passes %d', async (status) => {
    await expect(run({ [PATH]: { status } })).resolves.toEqual({
      status: 'pass', message: `https://a.test${PATH} answered ${status}`,
    });
  });

  it.each([200, 403])('fails %d', async (status) => {
    await expect(run({ [PATH]: { status } })).resolves.toEqual({
      status: 'fail', message: `https://a.test${PATH} answered ${status}, not 404 or 410`,
    });
  });

  it('says where a redirect ended', async () => {
    await expect(run({ [PATH]: { to: '/' }, '/': {} })).resolves.toEqual({
      status: 'fail', message: `https://a.test${PATH} redirected to https://a.test/, which answered 200, not 404 or 410`,
    });
  });

  it.each([429, 500, 503])('cannot judge a site that answers %i', async (status) => {
    await expect(run({ [PATH]: { status } })).rejects.toThrow(`https://a.test${PATH} answered ${status}`);
    await expect(run({ [PATH]: { to: '/busy' }, '/busy': { status } })).rejects.toThrow(`https://a.test/busy answered ${status}`);
  });

  it('cannot judge a failed request', async () => {
    await expect(run({ [PATH]: new Error('reset') })).rejects.toThrow('reset');
  });
});
