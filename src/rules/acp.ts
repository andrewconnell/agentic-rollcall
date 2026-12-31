// The discovery document of the Agentic Commerce Protocol. The API that it
// names is never asked.
import { isObject } from '../adapters/shared.ts';
import { cut, type Check } from '../own/check.ts';
import { acpServices, isDate, missingFile, readAcp } from '../own/commerce.ts';

const hasEntry = (value: unknown): boolean => Array.isArray(value) && value.length > 0;

// the first required field that is missing or wrong
function faultOf({ protocol, api_base_url: base, transports, capabilities }: Record<string, unknown>): string | null {
  if (!isObject(protocol) || typeof protocol['name'] !== 'string' || protocol['name'].toLowerCase() !== 'acp') {
    return 'protocol.name is not "acp"';
  }
  if (!isDate(protocol['version'])) return 'protocol.version is not a date (YYYY-MM-DD)';
  if (!hasEntry(protocol['supported_versions'])) return 'protocol.supported_versions is not a list with an entry';
  const api = typeof base === 'string' ? URL.parse(base) : null;
  if (api === null || !['http:', 'https:'].includes(api.protocol)) return 'api_base_url is not an http(s) URL';
  if (!hasEntry(transports)) return 'transports is not a list with an entry';
  return isObject(capabilities) && hasEntry(capabilities['services'])
    ? null : 'capabilities.services is not a list with an entry';
}

export const acp: Check = {
  rule: 'acp',
  judges: 'site',
  async run(ctx) {
    const found = await readAcp(ctx);
    if (!('json' in found)) return missingFile(ctx, found);
    const { url, json } = found;
    const fault = faultOf(json);
    if (fault !== null) return { status: 'warn', message: `${url}: ${fault}` };
    const { version } = json['protocol'] as Record<string, unknown>;
    const services = cut(acpServices(json).join(', '));
    return { status: 'pass', message: `${url} announces ACP ${String(version)} with the services ${services}` };
  },
};
