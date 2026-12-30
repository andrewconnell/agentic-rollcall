import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';

const run = (value: string) =>
  judge('nosniff', { [SITE]: { headers: { 'x-content-type-options': value } } });
const found = (value: string) => `${SITE} sends X-Content-Type-Options: ${value}`;

describe('nosniff', () => {
  it.each(['nosniff', 'NoSniff', 'nosniff, nosniff'])('passes %s', async (value) => {
    await expect(run(value)).resolves.toEqual({ status: 'pass', message: found(value) });
  });

  it.each(['sniff', 'no-sniff', 'off, nosniff'])('fails %s', async (value) => {
    await expect(run(value)).resolves.toEqual({ status: 'fail', message: `${found(value)}, not nosniff` });
  });

  it('fails a response without the header', async () => {
    await expect(judge('nosniff', { [SITE]: {} })).resolves.toEqual({
      status: 'fail', message: `${SITE} sends no X-Content-Type-Options header`,
    });
  });
});
