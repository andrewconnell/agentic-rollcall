import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';

const ENFORCED = 'content-security-policy';
const REPORT = 'content-security-policy-report-only';
const run = (headers: Record<string, string>) => judge('content-security-policy', { [SITE]: { headers } });

describe('content-security-policy', () => {
  it.each([
    "default-src 'self'",
    "upgrade-insecure-requests; SCRIPT-SRC-ELEM 'self'",
    "frame-ancestors 'none', img-src *",
  ])('passes %s', async (value) => {
    await expect(run({ [ENFORCED]: value })).resolves.toEqual({
      status: 'pass', message: `${SITE} sends Content-Security-Policy: ${value}`,
    });
  });

  it.each(['default-src *', "DEFAULT-SRC * 'unsafe-inline'; frame-ancestors 'none'"])(
    'warns %s, which restricts nothing', async (value) => {
      await expect(run({ [ENFORCED]: value })).resolves.toEqual({
        status: 'warn', message: `${SITE} sends Content-Security-Policy: ${value}, which restricts nothing`,
      });
    });

  it.each([
    "default-src *; script-src 'self'",
    "default-src *, default-src 'self'",
  ])('passes %s', async (value) => {
    await expect(run({ [ENFORCED]: value })).resolves.toMatchObject({ status: 'pass' });
  });

  it('shortens a long value', async () => {
    const value = `default-src ${'a'.repeat(300)}`;
    await expect(run({ [ENFORCED]: value })).resolves.toEqual({
      status: 'pass', message: `${SITE} sends Content-Security-Policy: ${value.slice(0, 200)}...`,
    });
  });

  it('warns a policy that only reports', async () => {
    await expect(run({ [REPORT]: "default-src 'self'", [ENFORCED]: "frame-ancestors 'self'" })).resolves.toEqual({
      status: 'warn',
      message: `${SITE} only reports, and does not enforce: Content-Security-Policy-Report-Only: default-src 'self'`,
    });
  });

  it('fails a policy that limits no loading', async () => {
    const value = "frame-ancestors 'self'; upgrade-insecure-requests";
    await expect(run({ [ENFORCED]: value, [REPORT]: 'report-uri /r' })).resolves.toEqual({
      status: 'fail',
      message: `${SITE} sends Content-Security-Policy: ${value}, which limits no source of scripts or other resources`,
    });
  });

  it.each<Record<string, string>>([{}, { [ENFORCED]: ' ' }])('fails without a policy', async (headers) => {
    await expect(run(headers)).resolves.toEqual({
      status: 'fail', message: `${SITE} sends no Content-Security-Policy header`,
    });
  });
});
