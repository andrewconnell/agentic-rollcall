import { describe, expect, it } from 'vitest';
import { HUGE, judge } from './context.ts';

const run = (answer: Parameters<typeof judge>[1][string]) => judge('llms-txt-size', { '/llms.txt': answer });

describe('llms-txt-size', () => {
  it.each([
    [50_000, 'pass'], [50_001, 'warn'], [100_000, 'warn'], [100_001, 'fail'],
  ])('judges %i characters as %s', async (length, status) => {
    // two code units and four bytes for each character
    await expect(run({ body: '\u{1F600}'.repeat(length) })).resolves.toEqual({
      status, message: `https://a.test/llms.txt has ${length} characters`,
    });
  });

  it.each([{ status: 404 }, { body: ' ' }, { body: '<!doctype html>', type: 'text/html' }])('skips %o', async (answer) => {
    await expect(run(answer)).resolves.toMatchObject({ status: 'skip', message: expect.stringContaining('no llms.txt') });
  });

  it('cannot judge a file over 5 MB', async () => {
    await expect(run(HUGE)).rejects.toThrow('larger than 5 MB');
  });
});
