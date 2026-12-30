import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';

const HEADER_CHECKS = ['hsts', 'content-security-policy', 'nosniff', 'frame-protection', 'referrer-policy'];

describe.each(HEADER_CHECKS)('%s on the home page', (id) => {
  it.each([400, 503])('cannot judge one that answers %d', async (status) => {
    await expect(judge(id, { [SITE]: { status } })).rejects.toThrow(`the home page answered ${status}`);
  });

  it('cannot judge a failed request', async () => {
    await expect(judge(id, { [SITE]: new Error('reset') })).rejects.toThrow('reset');
  });

  it('reads the headers of the response after redirects', async () => {
    const headers = {
      'strict-transport-security': 'max-age=31536000',
      'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
    };
    const finding = await judge(id, { [SITE]: { to: '/home' }, '/home': { headers } });
    expect(finding.status).toBe('pass');
    expect(finding.message).toMatch(`${SITE}home sends `);
  });
});
