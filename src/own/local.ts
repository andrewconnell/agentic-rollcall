// Which hosts are private or local, and which addresses a check may ask.
import { BlockList, isIP } from 'node:net';
import type { Deps } from '../types.ts';
import type { SiteContext } from './check.ts';
import type { OwnOptions } from './config.ts';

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

// an IP address without its brackets, a name without its final dot
const bare = (hostname: string): string => hostname.replace(/^\[|\]$/g, '').replace(/\.+$/, '');

/**
 * True for a private or local host. A courtesy check on the host as the URL writes it: names are
 * not resolved, so a public name that points at a private address gets by.
 */
export function isLocalHost(hostname: string): boolean {
  const host = bare(hostname);
  const family = isIP(host);
  if (family === 0) return LOCAL_NAME.test(host);
  return LOCAL.check(host, family === 4 ? 'ipv4' : 'ipv6');
}

// The hosts that a public site has no cause to send the scanner to: those
// above, and more that no public server has.
const PRIVATE_NAME = /\.(lan|localdomain|corp|home|intranet|svc|consul|docker|private)$|(^|\.)home\.arpa$/;
const PRIVATE = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['224.0.0.0', 4], ['240.0.0.0', 4],             // multicast, and reserved with broadcast
  ['168.63.129.16', 32],                           // a cloud's host, reachable from its machines
] as const) {
  PRIVATE.addSubnet(network, prefix);
  // the IPv6 addresses that hold one: compatible, mapped, translated and NAT64
  for (const before of ['::', '::ffff:', '::ffff:0:', '64:ff9b::']) {
    PRIVATE.addSubnet(`${before}${network}`, 96 + prefix, 'ipv6');
  }
  // 6to4 has it after the first 16 bits
  const [a, b, c, d] = network.split('.').map(Number) as [number, number, number, number];
  PRIVATE.addSubnet(`2002:${(a * 256 + b).toString(16)}:${(c * 256 + d).toString(16)}::`, 16 + prefix, 'ipv6');
}
PRIVATE.addAddress('::1', 'ipv6');
// 64:ff9b:1::/48 is NAT64 of a network's own, and 2001::/32 is Teredo, which hides the IPv4 it holds
for (const [network, prefix] of [
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8], ['64:ff9b:1::', 48], ['2001::', 32],
] as const) {
  PRIVATE.addSubnet(network, prefix, 'ipv6');
}

/**
 * True for a host that a public site must not send the scanner to. Wider than `isLocalHost`, which
 * decides what a caller may give the hosted scanners. It goes by the host as written too; the
 * fetcher also asks where a public name leads.
 */
export function isPrivateHost(hostname: string): boolean {
  if (isLocalHost(hostname)) return true;
  const host = bare(hostname);
  const family = isIP(host);
  if (family === 0) return !host.includes('.') || PRIVATE_NAME.test(host);
  return PRIVATE.check(host, family === 4 ? 'ipv4' : 'ipv6');
}

/**
 * Where the name of a host leads, by the addresses it has here: one that is private or local makes it
 * `private`. `unknown` when it has none or could not be resolved. Never rejects.
 */
export async function leadsTo(hostname: string, resolve: Deps['resolve']): Promise<'public' | 'private' | 'unknown'> {
  let addresses: string[];
  try {
    addresses = await resolve(hostname);
  } catch {
    return 'unknown';
  }
  if (addresses.length === 0) return 'unknown';
  // an IPv6 address can end in the name of a network card
  return addresses.some((address) => isPrivateHost(address.replace(/%.*$/, ''))) ? 'private' : 'public';
}

/** What a run may ask beside public hosts. */
export interface Allowed {
  local: boolean;                  // the scanned site is private or local: every host
  trusted: string[];               // the hosts that the caller named, with their ports
  site: string;                    // the host name of the scanned site
}

export function allowedFor({ site, local, pages }: OwnOptions): Allowed {
  const named = [site, ...pages.list, ...(pages.sitemap === null ? [] : [pages.sitemap.url])];
  return {
    local: local || isPrivateHost(new URL(site).hostname),
    trusted: [...new Set(named.map((url) => new URL(url).host))],
    site: new URL(site).hostname,
  };
}

/**
 * The address that a page or a file of the site names, or null when it must not be asked: it is no
 * absolute http(s) URL, it carries credentials, or it leads from a public site to a private or
 * local host, by the host as written. The fetcher refuses such a host too, also after a redirect,
 * and one whose name resolves to such an address.
 */
export function mayAsk(ctx: Pick<SiteContext, 'site'>, url: string | URL): URL | null {
  const parsed = URL.parse(String(url));
  if (parsed === null || !['http:', 'https:'].includes(parsed.protocol)) return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  return isPrivateHost(parsed.hostname) && !isPrivateHost(new URL(ctx.site).hostname) ? null : parsed;
}
