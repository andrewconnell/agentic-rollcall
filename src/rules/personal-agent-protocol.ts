import { isObject } from '../adapters/shared.ts';
import { poppy } from '../own/agent-files.ts';
import { cut, type Check } from '../own/check.ts';
import { isPrivateHost } from '../own/local.ts';

const NAMED = 3;       // faults, named in the message
const WALKED = 1_000;  // values looked at for an address
const PATH = '/.well-known/poppy.json';
// `endpoint`, `url` and the longer names that end in them
const ADDRESS = /(^|_)(endpoint|url)$/;

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

// the addresses that `agent.protocols`, `apis`, `web` and `tasks` name
function addressesOf({ agent, apis, web, tasks }: Record<string, unknown>): string[] {
  const left: unknown[] = [isObject(agent) ? agent.protocols : undefined, apis, web, tasks];
  const found: string[] = [];
  for (let at = 0; at < left.length && at < WALKED; at += 1) {
    const value = left[at];
    if (typeof value !== 'object' || value === null) continue;
    for (const [name, inner] of Object.entries(value)) {
      if (ADDRESS.test(name) && typeof inner === 'string') found.push(inner);
      else left.push(inner);
    }
  }
  return found;
}

function faultsOf(value: Record<string, unknown>, finalUrl: string, local: boolean): string[] {
  const { protocol_version: version, organization, agent, apis, web } = value;
  const { host, pathname } = new URL(finalUrl);
  const { name, domain } = isObject(organization) ? organization : {};
  const faults: string[] = [];
  if (typeof version !== 'string' || !/^\d+\.\d+$/.test(version)) {
    faults.push('protocol_version is not of the form major.minor');
  }
  if (!isText(name)) faults.push('no organization.name');
  if (typeof domain !== 'string' || domain.toLowerCase() !== host) faults.push(`organization.domain is not ${host}`);
  if (agent === undefined && apis === undefined && web === undefined) faults.push('none of agent, apis and web');
  const secure = local ? /^https?:\/\//i : /^https:\/\//i;
  const open = addressesOf(value).find((address) => !secure.test(address));
  if (open !== undefined) faults.push(`${cut(open)} is not https`);
  if (pathname !== PATH) faults.push(`it redirects to ${cut(finalUrl)}`);
  return faults;
}

export const personalAgentProtocol: Check = {
  rule: 'personal-agent-protocol',
  judges: 'site',
  async run(ctx) {
    const file = await poppy(ctx);
    if ('none' in file) return { status: 'fail', message: `no discovery file: ${file.none}` };
    const faults = faultsOf(file.value, file.finalUrl, isPrivateHost(new URL(ctx.site).hostname));
    if (faults.length === 0) return { status: 'pass', message: `${file.url} is a complete discovery file` };
    const more = faults.length > NAMED ? `; ${faults.length - NAMED} more` : '';
    return { status: 'warn', message: `${file.url}: ${faults.slice(0, NAMED).join('; ')}${more}` };
  },
};
