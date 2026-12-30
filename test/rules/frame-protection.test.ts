import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';

const run = (headers: Record<string, string>) => judge('frame-protection', { [SITE]: { headers } });
const none = `${SITE} sends no X-Frame-Options header and no Content-Security-Policy frame-ancestors`;

describe('frame-protection', () => {
  it.each(['DENY', 'sameorigin', 'SAMEORIGIN, SAMEORIGIN'])('passes X-Frame-Options: %s', async (value) => {
    await expect(run({ 'x-frame-options': value })).resolves.toEqual({
      status: 'pass', message: `${SITE} sends X-Frame-Options: ${value}`,
    });
  });

  it('passes a policy with frame-ancestors', async () => {
    const value = "default-src 'self'; Frame-Ancestors https://b.test";
    await expect(run({ 'content-security-policy': value })).resolves.toEqual({
      status: 'pass', message: `${SITE} sends Content-Security-Policy: ${value}`,
    });
  });

  it.each(['frame-ancestors *', "frame-ancestors 'self' *"])('fails %s, whatever X-Frame-Options says', async (value) => {
    await expect(run({ 'content-security-policy': value, 'x-frame-options': 'DENY' })).resolves.toEqual({
      status: 'fail', message: `${SITE} sends Content-Security-Policy: ${value}, which lets any site frame the page`,
    });
  });

  it.each([
    "frame-ancestors *, frame-ancestors 'self'",
    'frame-ancestors',
  ])('passes %s', async (value) => {
    await expect(run({ 'content-security-policy': value })).resolves.toMatchObject({ status: 'pass' });
  });

  it('fails a response with neither', async () => {
    await expect(run({})).resolves.toEqual({ status: 'fail', message: none });
  });

  it('names an X-Frame-Options value that protects nothing', async () => {
    await expect(run({ 'x-frame-options': 'ALLOW-FROM https://b.test' })).resolves.toEqual({
      status: 'fail',
      message: `${SITE} sends X-Frame-Options: ALLOW-FROM https://b.test, not DENY or SAMEORIGIN, `
        + 'and no Content-Security-Policy frame-ancestors',
    });
  });

  it('does not count a policy that only reports', async () => {
    await expect(run({ 'content-security-policy-report-only': "frame-ancestors 'none'" })).resolves.toEqual({
      status: 'fail', message: none,
    });
  });
});
