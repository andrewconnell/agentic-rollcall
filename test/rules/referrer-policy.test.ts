import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';

const run = (value: string) => judge('referrer-policy', { [SITE]: { headers: { 'referrer-policy': value } } });
const found = (value: string) => `${SITE} sends Referrer-Policy: ${value}`;

describe('referrer-policy', () => {
  it.each(['no-referrer', 'unsafe-url, Strict-Origin-When-Cross-Origin', 'same-origin, made-up'])(
    'passes %s', async (value) => {
      await expect(run(value)).resolves.toEqual({ status: 'pass', message: found(value) });
    });

  it.each(['unsafe-url', 'no-referrer, UNSAFE-URL', 'unsafe-url, made-up'])('fails %s', async (value) => {
    await expect(run(value)).resolves.toEqual({
      status: 'fail', message: `${found(value)}, which passes on the whole address as unsafe-url`,
    });
  });

  it.each(['made-up', ''])('fails a value with no policy a browser knows: "%s"', async (value) => {
    await expect(run(value)).resolves.toEqual({
      status: 'fail', message: `${found(value)}, which names no known policy`,
    });
  });

  it('fails a response without the header', async () => {
    await expect(judge('referrer-policy', { [SITE]: {} })).resolves.toEqual({
      status: 'fail', message: `${SITE} sends no Referrer-Policy header`,
    });
  });
});
