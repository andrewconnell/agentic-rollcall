// The profile of the Universal Commerce Protocol. Only what every version of it
// has asked for is judged.
import { isObject } from '../adapters/shared.ts';
import { sameHostname } from '../own/access.ts';
import { cut, type Check } from '../own/check.ts';
import { isDate, missingFile, readUcp, ucpCapabilities } from '../own/commerce.ts';

// a redirect that only changes the scheme, `www.` or a closing slash leads to the same address
function movedAway(from: URL, to: URL): boolean {
  const path = ({ pathname }: URL): string => (pathname.endsWith('/') ? pathname.slice(0, -1) : pathname);
  return !sameHostname(from.hostname, to.hostname) || path(from) !== path(to);
}

export const ucp: Check = {
  rule: 'ucp',
  judges: 'site',
  async run(ctx) {
    const found = await readUcp(ctx);
    if (!('json' in found)) return missingFile(ctx, found);
    const { url, json, response } = found;
    const { version, services } = json['ucp'] as Record<string, unknown>;   // `readUcp` gave an object
    const warn = (why: string) => ({ status: 'warn' as const, message: `${url}${why}` });
    if (!isDate(version)) return warn(': ucp.version is not a date (YYYY-MM-DD)');
    if (!isObject(services) || Object.keys(services).length === 0) return warn(': ucp.services is not an object with a service');
    if (movedAway(new URL(url), new URL(response.finalUrl))) {
      return warn(` redirects to ${cut(response.finalUrl)}, which the standard forbids`);
    }
    const count = ucpCapabilities(json).length;
    return { status: 'pass', message: `${url} is a UCP ${version} profile; capabilities: ${count}` };
  },
};
