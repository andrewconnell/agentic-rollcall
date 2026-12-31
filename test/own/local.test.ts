import { describe, expect, it } from 'vitest';
import { allowedFor, isLocalHost, isPrivateHost, mayAsk } from '../../src/own/local.ts';
import type { OwnOptions } from '../../src/own/config.ts';
import { context } from '../rules/context.ts';

describe('isLocalHost', () => {
  it.each(['localhost', 'localhost.', 'app.localhost', 'nas.local', 'x.internal', '127.0.0.1', '[::1]', '[fd00::1]'])(
    'is true for %s', (host) => expect(isLocalHost(host)).toBe(true),
  );
  it.each(['a.test', 'local', 'internal.a.test', '8.8.8.8', '[2001:db8::1]'])(
    'is false for %s', (host) => expect(isLocalHost(host)).toBe(false),
  );
});

describe('isPrivateHost', () => {
  it.each([
    'localhost', 'nas.local', '10.0.0.1', '0.1.2.3', '100.64.0.1', '100.127.255.255', '192.0.0.8', '198.19.0.1',
    '224.0.0.1', '239.1.1.1', '255.255.255.255', '[64:ff9b::a00:1]', '[2002:a00:1::1]', '[2002:c0a8:101::]',
    '[::ffff:a9fe:a9fe]', '[::ffff:0:a00:1]', '[::6440:1]', '[::1]', '[fd00::1]', '[fe80::1]', '[fec0::1]', '[ff02::1]',
    'intranet', 'intranet.', 'router.lan', 'pi.home.arpa', 'home.arpa', 'x.localdomain',
    'wiki.corp', 'nas.home', 'git.intranet.', '240.0.0.1', '254.1.2.3', '168.63.129.16', '[::ffff:168.63.129.16]',
    'kubernetes.default.svc', 'db.svc.cluster.local', 'x.consul', 'x.private', 'x.docker', 'kubernetes', 'db.internal', 'x.localhost',
    '[64:ff9b:1::808:808]', '[2001::1]', '[2001:0:4136:e378::1]',
  ])('is true for %s', (host) => expect(isPrivateHost(host)).toBe(true));

  it.each([
    'a.test', 'lan.a.test', 'a.arpa', 'myhome.arpa', '8.8.8.8', '100.63.0.1', '100.128.0.1', '192.0.1.1', '198.20.0.1',
    '223.255.255.255', '[64:ff9b::808:808]', '[2002:808:808::1]', '[::ffff:808:808]', '[2606:4700::1]',
    'corp.test', 'home.test', 'svc.test', 'docker.test', 'mysvc.test', '168.63.129.17', '[64:ff9b:2::1]', '[2001:1::1]',
  ])('is false for %s', (host) => expect(isPrivateHost(host)).toBe(false));

  it('does not change what the hosted scanners may be sent', () => {
    expect(['intranet', 'router.lan', '100.64.0.1', '224.0.0.1'].filter(isLocalHost)).toEqual([]);
  });
});

describe('allowedFor', () => {
  const own = (site: string, list: string[], sitemap: string | null, local = false): OwnOptions => ({
    site, profiles: 'all', dns: [], exclude: [], addons: {}, maxPages: 1, local,
    pages: { list, sitemap: sitemap === null ? null : { url: sitemap, include: [], exclude: [], sample: null } },
  });

  it('trusts each host that the caller named', () => {
    expect(allowedFor(own('https://a.test/', ['https://a.test/x', 'https://a.test/y'], 'http://localhost:3000/s.xml')))
      .toEqual({ local: false, trusted: ['a.test', 'localhost:3000'], site: 'a.test' });
  });

  it('allows a local site every host, by the wider test too', () => {
    expect(allowedFor(own('http://localhost:80/', [], null, true))).toEqual({ local: true, trusted: ['localhost'], site: 'localhost' });
    expect(allowedFor(own('http://intranet/', [], null)).local).toBe(true);
  });
});

describe('mayAsk', () => {
  const { ctx } = context({});

  it.each([
    'http://localhost:3000/x', 'http://api.localhost/', 'http://nas.local/', 'http://db.internal./',
    'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://0.0.0.0/', 'http://10.0.0.1/',
    'http://172.16.0.1/', 'http://192.168.1.1/', 'http://169.254.169.254/latest/',
    'http://[::]/', 'http://[::1]/', 'http://[::ffff:10.0.0.1]/', 'http://[::127.0.0.1]/', 'http://[fd00::1]/',
    'http://[fe80::1]/', 'http://intranet/', 'http://100.64.0.1/',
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
