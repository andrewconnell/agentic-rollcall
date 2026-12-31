import { isObject } from '../adapters/shared.ts';
import { cut, readJson, reasonOf, requireAnswer, type Check, type SiteContext } from '../own/check.ts';
import { readAddress, readFile } from '../own/files.ts';

const CURRENT = '/.well-known/agent-skills/index.json';
const OLDER = '/.well-known/skills/index.json';          // the address of the first draft
const SKILL = /^skill\.md$/i;
const TESTED = 3;          // skills asked for at their address

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/i;
const TYPES: readonly unknown[] = ['skill-md', 'archive'];

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

// The first field that keeps a skill from being complete, or null. Version 0.2.0
// of the draft has a url, a type and a digest; version 0.1.0 has a list of files.
function faultOf(skill: unknown): string | null {
  if (!isObject(skill)) return 'entry';
  const { name, description, url, type, digest, files } = skill;
  if (typeof name !== 'string' || name.length > 64 || !NAME.test(name)) return 'name';
  if (!isText(description)) return 'description';
  if (Array.isArray(files) && files.some((each) => typeof each === 'string')) return null;
  if (!isText(url)) return url === undefined && files !== undefined ? 'files' : 'url';
  if (!TYPES.includes(type)) return 'type';
  return typeof digest === 'string' && DIGEST.test(digest) ? null : 'digest';
}

// a bare list can be anything, so one of its entries has to look like a skill
const looksListed = (skill: unknown): boolean => isObject(skill) && typeof skill.name === 'string'
  && ['description', 'url', 'files'].some((field) => skill[field] !== undefined);

interface Index { url: string; finalUrl: string; skills: unknown[]; bare: boolean; schema: boolean }

// the list of skills at an address, or what answers there instead
async function readIndex(ctx: SiteContext, path: string): Promise<Index | string> {
  const response = await readFile(ctx, path);
  const { url, finalUrl, status } = response;
  if (status !== 200) return `${url} answered ${status}`;
  const value = readJson(response)?.value;
  if (isObject(value) && Array.isArray(value.skills)) {
    return { url, finalUrl, skills: value.skills, bare: false, schema: isText(value.$schema) };
  }
  if (Array.isArray(value) && value.some(looksListed)) {
    return { url, finalUrl, skills: value, bare: true, schema: false };
  }
  return `${url} answered 200 without a list of skills`;
}

// the first skills that have an address, which are asked whether they are there
async function brokenOf(ctx: SiteContext, { finalUrl, skills }: Index): Promise<string[]> {
  const addresses: string[] = [];
  for (const skill of skills) {
    if (addresses.length === TESTED) break;
    const to = isObject(skill) && isText(skill.url) ? URL.parse(skill.url, finalUrl) : null;
    if (to !== null && /^https?:$/.test(to.protocol)) addresses.push(to.href);
  }
  const broken = await Promise.all(addresses.map(async (address) => {
    try {
      const response = await readAddress(ctx, address, { known: SKILL, body: false });
      requireAnswer(response);
      const { status } = response;
      return status === 404 || status === 410 ? `${cut(address)} answered ${status}` : null;
    } catch {
      return null;      // no answer says nothing about the skill
    }
  }));
  return broken.filter((each) => each !== null);
}

async function faultsOf(ctx: SiteContext, index: Index): Promise<string[]> {
  const { skills, bare, schema } = index;
  const faults = bare ? ['it is a JSON list, not an object'] : [];
  if (skills.length === 0) faults.push('the list is empty');
  const at = skills.findIndex((skill) => faultOf(skill) !== null);
  if (at !== -1) faults.push(`skill ${at + 1} has no valid ${faultOf(skills[at])!}`);
  // the first draft had neither urls nor a $schema
  if (!bare && !schema && skills.some((skill) => isObject(skill) && skill.url !== undefined)) {
    faults.push('it has no $schema');
  }
  return [...faults, ...await brokenOf(ctx, index)];
}

export const agentSkillsIndex: Check = {
  rule: 'agent-skills-index',
  judges: 'site',
  async run(ctx) {
    const current = await readIndex(ctx, CURRENT).catch((reason: unknown) => ({ reason }));
    if (typeof current !== 'string' && !('reason' in current)) {
      const faults = await faultsOf(ctx, current);
      const { length } = current.skills;
      return faults.length === 0
        ? { status: 'pass', message: `${current.url} lists ${length} ${length === 1 ? 'skill' : 'skills'}` }
        : { status: 'warn', message: `${current.url}: ${faults.join('; ')}` };
    }
    const older = await readIndex(ctx, OLDER).catch((reason: unknown) => {
      throw typeof current === 'string' ? reason : current.reason;
    });
    if (typeof older === 'string') {
      if (typeof current !== 'string') throw current.reason;
      return { status: 'fail', message: `no skills index: ${current}; ${older}` };
    }
    if (typeof current === 'string') {
      return { status: 'warn', message: `the index is only at ${older.url}; ${current}` };
    }
    const at = new URL(CURRENT, ctx.site).href;
    return {
      status: 'warn',
      message: `${at} could not be read (${reasonOf(current.reason)}); ${older.url}, the older address, has a list`,
    };
  },
};
