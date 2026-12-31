// A site without an agent has no card to publish, so only a site that names
// one in another file can fail.
import { isObject } from '../adapters/shared.ts';
import { aiCatalog, poppy } from '../own/agent-files.ts';
import { cut, readJsonObject, type Check, type SiteContext } from '../own/check.ts';
import { mayAsk } from '../own/local.ts';

const CARD = '/.well-known/agent-card.json';
const OLDER = '/.well-known/agent.json';          // the address of the first versions
const TYPE = 'application/a2a-agent-card+json';
const TRIED = 3;       // entries of the catalog, read until one is a card

type Card = Record<string, unknown>;

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';

const isCard = (value: Card): boolean => isText(value.name)
  && ['skills', 'supportedInterfaces', 'url'].some((member) => value[member] !== undefined);

function lacksOf({ name, description, version, skills, supportedInterfaces, url }: Card): string | null {
  const lacks = Object.entries({ name, description, version }).flatMap(([member, value]) => (isText(value) ? [] : [member]));
  if (!Array.isArray(skills)) lacks.push('skills');
  const reached = isText(url) || (Array.isArray(supportedInterfaces)
    && supportedInterfaces.some((each) => isObject(each) && isText(each.url)));
  if (!reached) lacks.push('an address');
  if (lacks.length < 2) return lacks[0] ?? null;
  return `${lacks.slice(0, -1).join(', ')} and ${lacks.at(-1)!}`;
}

// the card at an address, or why there is none. Throws as `readJsonObject` does
async function cardAt(ctx: SiteContext, address: string): Promise<{ card: Card } | { none: string }> {
  const file = await readJsonObject(ctx, address);
  if ('none' in file) return { none: `${address} ${file.none}` };
  return isCard(file.value) ? { card: file.value } : { none: `${address} is not an agent card` };
}

interface Named { by: string | null; entries: Array<{ url: string | null; data: Card | null }>; unread: unknown[] }

// what the other files say of an A2A agent
async function namedAgent(ctx: SiteContext): Promise<Named> {
  const [catalog, file] = await Promise.allSettled([aiCatalog(ctx), poppy(ctx)]);
  const entries = catalog.status === 'fulfilled' && !('none' in catalog.value)
    ? catalog.value.entries.filter(({ type }) => type.toLowerCase() === TYPE) : [];
  let by = entries.length > 0 ? 'the AI catalog' : null;
  if (by === null && file.status === 'fulfilled' && !('none' in file.value)) {
    const { agent } = file.value.value;
    const protocols: unknown[] = isObject(agent) && Array.isArray(agent.protocols) ? agent.protocols : [];
    if (protocols.some((each) => isObject(each) && typeof each.type === 'string' && each.type.toLowerCase() === 'a2a')) {
      by = 'poppy.json';
    }
  }
  const unread = [catalog, file].flatMap((each) => (each.status === 'rejected' ? [each.reason as unknown] : []));
  return { by, entries, unread };
}

// the card that an entry of the catalog holds or leads to, and where it is
async function listedCard(ctx: SiteContext, entries: Named['entries']): Promise<{ card: Card; at: string } | null> {
  for (const { url, data } of entries.slice(0, TRIED)) {
    if (data !== null && isCard(data)) return { card: data, at: 'inline in the AI catalog' };
    if (url === null || mayAsk(ctx, url) === null) continue;
    const found = await cardAt(ctx, url);
    if ('card' in found) return { card: found.card, at: `at ${cut(url)}` };
  }
  return null;
}

const elsewhere = (at: string, card: Card): string => {
  const lacks = lacksOf(card);
  return `the card is ${at}, not at ${CARD}${lacks === null ? '' : `; it lacks ${lacks}`}`;
};

export const a2aAgentCard: Check = {
  rule: 'a2a-agent-card',
  judges: 'site',
  async run(ctx) {
    const address = new URL(CARD, ctx.site).href;
    const current = await cardAt(ctx, address);
    if ('card' in current) {
      const lacks = lacksOf(current.card);
      return lacks === null
        ? { status: 'pass', message: `${address} describes the agent` }
        : { status: 'warn', message: `${address} lacks ${lacks}` };
    }
    const olderAddress = new URL(OLDER, ctx.site).href;
    const older = await cardAt(ctx, olderAddress);
    if ('card' in older) return { status: 'warn', message: elsewhere(`at ${olderAddress}`, older.card) };

    const { by, entries, unread } = await namedAgent(ctx);
    const listed = await listedCard(ctx, entries);
    if (listed !== null) return { status: 'warn', message: elsewhere(listed.at, listed.card) };
    if (by !== null) return { status: 'fail', message: `${by} names an A2A agent, but ${current.none}` };
    if (unread.length > 0) throw unread[0];
    return { status: 'skip', message: `the site names no A2A agent, and ${current.none}` };
  },
};
