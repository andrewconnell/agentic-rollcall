import { describe, expect, it } from 'vitest';
import { judgePage, SITE, type Canned } from './context.ts';

const run = (headers: Record<string, string>) => judgePage('cache-headers', '', headers);
const status = async (headers: Record<string, string>) => (await run(headers)).status;
const cache = (value: string, more: Record<string, string> = {}) => status({ 'cache-control': value, ...more });
const ETAG = { etag: '"1"' };
const DATE = 'Thu, 31 Dec 2026 00:00:00 GMT';
const at = (seconds: number) => new Date(Date.parse(DATE) + seconds * 1000).toUTCString();

describe('cache-headers', () => {
  it('names what the response sends', async () => {
    await expect(run({ 'cache-control': 'max-age=60', ...ETAG })).resolves.toEqual({
      status: 'pass', message: `${SITE} sends cache-control: max-age=60, with an ETag or Last-Modified header`,
    });
    await expect(run({})).resolves.toEqual({
      status: 'warn', message: `${SITE} sends no caching headers, without an ETag or Last-Modified header`,
    });
  });

  it.each(['no-cache', 'No-Store, max-age=999999', 'max-age=0', 'max-age=3600', 'max-age="60"', 'max-age=soon'])(
    'passes %s', async (value) => {
      expect(await cache(value)).toBe('pass');
    });

  it('judges a long lifetime by the validator', async () => {
    expect(await cache('max-age=3601')).toBe('warn');
    expect(await cache('max-age=86400')).toBe('warn');
    expect(await cache('max-age=86401')).toBe('fail');
    expect(await cache('max-age=86401', ETAG)).toBe('warn');
    expect(await cache('max-age=86401', { 'last-modified': DATE })).toBe('warn');
  });

  it('passes no lifetime with a validator', async () => {
    expect(await status(ETAG)).toBe('pass');
    expect(await cache('public', ETAG)).toBe('pass');
  });

  it('takes Expires less Date when there is no max-age', async () => {
    expect(await status({ date: DATE, expires: at(3600) })).toBe('pass');
    expect(await status({ date: DATE, expires: at(3601) })).toBe('warn');
    expect(await status({ date: DATE, expires: at(86_401) })).toBe('fail');
    expect(await status({ expires: '0' })).toBe('pass');
    expect(await status({ date: DATE, expires: 'never' })).toBe('pass');
    expect(await status({ expires: 'Thu, 01 Jan 2099 00:00:00 GMT' })).toBe('fail');   // no Date: the clock here
    expect(await cache('max-age=60', { date: DATE, expires: at(86_401) })).toBe('pass');
  });

  it('warns when a shared cache may hold the old copy', async () => {
    expect(await cache('max-age=60, s-maxage=86400')).toBe('pass');
    expect(await cache('max-age=60, s-maxage=86401')).toBe('warn');
    expect(await cache('s-maxage=31536000', ETAG)).toBe('warn');
  });

  it.each(['no-cache', 'no-store', 'private, max-age=60'])('leaves s-maxage out beside %s', async (value) => {
    expect(await cache(`${value}, s-maxage=86401`, ETAG)).toBe('pass');
  });

  describe('llms.txt', () => {
    const second = `${SITE}b`;
    const stale: Canned = { body: '# T', headers: { 'cache-control': 'max-age=999999' } };
    const judged = (llms: Canned, url = SITE, value = 'no-cache') =>
      judgePage('cache-headers', '', { 'cache-control': value }, {
        url, pages: [SITE, second], files: { '/llms.txt': llms },
      });

    it('is judged with the first page', async () => {
      await expect(judged(stale)).resolves.toMatchObject({
        status: 'fail', message: expect.stringContaining(`${SITE}llms.txt sends cache-control: max-age=999999`),
      });
      await expect(judged(stale, second)).resolves.toMatchObject({ status: 'pass' });
    });

    it('does not speak for the page when it is no worse', async () => {
      await expect(judged(stale, SITE, 'max-age=999999')).resolves.toMatchObject({
        message: expect.stringContaining(`${SITE} sends`),
      });
    });

    it.each([{ status: 404 }, { status: 503 }, new Error('reset')])('is left out when %o', async (answer) => {
      await expect(judged(answer as Canned)).resolves.toMatchObject({ status: 'pass' });
    });
  });
});
