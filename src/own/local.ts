// Which hosts are private or local, and which addresses a check may ask.
import { BlockList, isIP } from 'node:net';
import type { SiteContext } from './check.ts';

const LOCAL_NAME = /^localhost$|\.(localhost|local|internal)$/;

const LOCAL = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 32], ['127.0.0.0', 8], ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['169.254.0.0', 16],
] as const) {
  LOCAL.addSubnet(network, prefix);
  // the IPv4-compatible form, such as ::127.0.0.1; `::` is 0.0.0.0 in it
  LOCAL.addSubnet(`::${network}`, 96 + prefix, 'ipv6');
}
LOCAL.addAddress('::1', 'ipv6');
LOCAL.addSubnet('fc00::', 7, 'ipv6');
LOCAL.addSubnet('fe80::', 10, 'ipv6');

/**
 * True for a private or local host. A courtesy check on the host as the URL writes it: names are
 * not resolved, so a public name that points at a private address gets by.
 */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  const family = isIP(host);
  if (family === 0) return LOCAL_NAME.test(host);
  return LOCAL.check(host, family === 4 ? 'ipv4' : 'ipv6');
}

/**
 * The address that a page or a file of the site names, or null when it must not be asked: it is no
 * absolute http(s) URL, it carries credentials, or it leads from a public site to a private or
 * local host. Goes by the host as written, as `isLocalHost` does, and says nothing of where the
 * address redirects to.
 */
export function mayAsk(ctx: SiteContext, url: string | URL): URL | null {
  const parsed = URL.parse(String(url));
  if (parsed === null || !['http:', 'https:'].includes(parsed.protocol)) return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  return isLocalHost(parsed.hostname) && !isLocalHost(new URL(ctx.site).hostname) ? null : parsed;
}
