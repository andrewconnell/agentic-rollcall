import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';

const NAME = 'strict-transport-security';
const run = (value?: string) =>
  judge('hsts', { [SITE]: value === undefined ? {} : { headers: { [NAME]: value } } });
const found = (value: string) => `${SITE} sends Strict-Transport-Security: ${value}`;

describe('hsts', () => {
  it.each([
    'max-age=31536000',
    'includeSubDomains; MAX-AGE = "63072000" ; preload',
    'max-age=31536000, max-age=1',
  ])('passes %s', async (value) => {
    await expect(run(value)).resolves.toEqual({ status: 'pass', message: found(value) });
  });

  it.each(['max-age=31535999', 'max-age=0', 'max-age=300, max-age=31536000'])('warns %s', async (value) => {
    await expect(run(value)).resolves.toEqual({
      status: 'warn', message: `${found(value)}, a max-age under 31536000`,
    });
  });

  it.each(['includeSubDomains', 'max-age=soon', 's-max-age=31536000'])('fails %s', async (value) => {
    await expect(run(value)).resolves.toEqual({ status: 'fail', message: `${found(value)}, with no max-age` });
  });

  it('fails a response without the header', async () => {
    await expect(run()).resolves.toEqual({
      status: 'fail', message: `${SITE} sends no Strict-Transport-Security header`,
    });
  });

  it('skips a home page that ends on http:', async () => {
    const headers = { [NAME]: 'max-age=31536000' };
    await expect(judge('hsts', { [SITE]: { to: 'http://a.test/' }, 'http://a.test/': { headers } })).resolves.toEqual({
      status: 'skip', message: 'the home page is http://a.test/, and browsers heed this header only over https:',
    });
  });

  it('skips an http: site', async () => {
    await expect(judge('hsts', {}, 'http://a.test/')).resolves.toEqual({
      status: 'skip', message: 'the site is http://a.test/, and browsers heed this header only over https:',
    });
  });
});
