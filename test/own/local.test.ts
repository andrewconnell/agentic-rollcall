import { describe, expect, it } from 'vitest';
import { isLocalHost, mayAsk } from '../../src/own/local.ts';
import { context } from '../rules/context.ts';

describe('isLocalHost', () => {
  it.each(['localhost', 'localhost.', 'app.localhost', 'nas.local', 'x.internal', '127.0.0.1', '[::1]', '[fd00::1]'])(
    'is true for %s', (host) => expect(isLocalHost(host)).toBe(true),
  );
  it.each(['a.test', 'local', 'internal.a.test', '8.8.8.8', '[2001:db8::1]'])(
    'is false for %s', (host) => expect(isLocalHost(host)).toBe(false),
  );
});

describe('mayAsk', () => {
  const { ctx } = context({});

  it.each([
    'http://localhost:3000/x', 'http://api.localhost/', 'http://nas.local/', 'http://db.internal./',
    'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://0.0.0.0/', 'http://10.0.0.1/',
    'http://172.16.0.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/',
    'http://[::]/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://[::127.0.0.1]/', 'http://[fd00::1]/',
    'http://[fe80::1]/',
  ])('refuses %s to a public site', (url) => {
    expect(mayAsk(ctx, url)).toBeNull();
    expect(mayAsk({ ...ctx, site: 'http://localhost:8787/' }, url)).toEqual(new URL(url));
  });

  it.each(['ftp://b.test/', 'file:///etc/passwd', 'https://me@b.test/', 'https://:pw@b.test/', '/path', 'http://['])(
    'refuses %s', (url) => expect(mayAsk(ctx, url)).toBeNull(),
  );

  it('gives any other public address, also of another host', () => {
    expect(mayAsk(ctx, 'https://API.b.test/v1?x=1')?.href).toBe('https://api.b.test/v1?x=1');
    expect(mayAsk(ctx, new URL('http://8.8.8.8/'))?.href).toBe('http://8.8.8.8/');
  });
});
