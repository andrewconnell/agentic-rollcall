import { describe, expect, it } from 'vitest';
import { context, judge, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';
import { BLOG, json, SIGNS, STORE } from './store.ts';
import { NO_STORE } from '../../src/own/commerce.ts';
import { CHECKS } from '../../src/rules/index.ts';

const CARD_PATH = '/.well-known/agent-card.json';
const OLD_PATH = '/.well-known/agent.json';
const UCP_PATH = '/.well-known/ucp';
const EXTENSION = 'https://github.com/google-agentic-commerce/ap2/v1';
const card = (extensions: unknown[]) => json({ name: 'Shop', capabilities: { extensions } });
const AP2 = card([{ uri: EXTENSION, params: { roles: ['merchant'] } }]);
const PLAIN = card([]);
const profile = (name: string) => json({
  ucp: { version: '2026-04-08', services: {}, capabilities: { [name]: [] } },
});
const MANDATE = profile('dev.ucp.common.payment.ap2_mandate');
const NO_CARD = { status: 'skip', message: 'no A2A agent card, so no store agent to judge' };
const run = (files: Record<string, Canned>) => judge('ap2', { '/': STORE, ...files });

describe('ap2', () => {
  it('passes a card with the extension, and asks nothing else', async () => {
    const { ctx, asked } = context({ [CARD_PATH]: AP2 });
    const check = CHECKS.get('ap2')!;
    if (check.judges !== 'site') throw new Error('no site check');
    await expect(check.run(ctx)).resolves.toEqual({
      status: 'pass', message: `https://a.test${CARD_PATH} declares AP2: ${EXTENSION}`,
    });
    expect(asked).toEqual([`https://a.test${CARD_PATH}`]);
  });

  it('passes a card at the older path', async () => {
    await expect(run({ [OLD_PATH]: AP2 })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each<Record<string, Canned>>([{ [CARD_PATH]: PLAIN }, {}, { [CARD_PATH]: { status: 503 } }])(
    'passes an AP2 capability of the UCP profile: %o', async (files) => {
      await expect(run({ ...files, [UCP_PATH]: MANDATE })).resolves.toEqual({
        status: 'pass', message: `https://a.test${UCP_PATH} has the AP2 mandate capability`,
      });
    },
  );

  it('warns a store whose card does not declare AP2', async () => {
    await expect(run({ [CARD_PATH]: PLAIN, [UCP_PATH]: profile('dev.ucp.shopping.checkout') })).resolves.toEqual({
      status: 'warn',
      message: `https://a.test${CARD_PATH} declares no AP2 extension, and the site is a store: ${SIGNS}`,
    });
  });

  it('fails a declaration whose roles are no list, unless the UCP profile has AP2', async () => {
    const broken = card([{ uri: EXTENSION, params: { roles: 'merchant' } }]);
    await expect(run({ [CARD_PATH]: broken })).resolves.toEqual({
      status: 'fail', message: `https://a.test${CARD_PATH} declares AP2 (${EXTENSION}), but its roles are not a list with a role, and the site is a store: ${SIGNS}`,
    });
    await expect(run({ '/': BLOG, [CARD_PATH]: broken })).resolves.toEqual({
      status: 'warn', message: `https://a.test${CARD_PATH} declares AP2 (${EXTENSION}), but its roles are not a list with a role`,
    });
    await expect(run({ [CARD_PATH]: broken, [UCP_PATH]: MANDATE })).resolves.toMatchObject({ status: 'pass' });
  });

  it('passes a good declaration beside a broken one', async () => {
    const both = card([{ uri: EXTENSION, params: { roles: [] } }, { uri: EXTENSION, params: { roles: ['merchant'] } }]);
    await expect(run({ [CARD_PATH]: both })).resolves.toMatchObject({ status: 'pass' });
  });

  it('skips a card on a site that is no store', async () => {
    await expect(run({ '/': BLOG, [CARD_PATH]: PLAIN })).resolves.toEqual({ status: 'skip', message: NO_STORE });
  });

  it.each<Record<string, Canned>>([
    {},
    { [CARD_PATH]: { status: 403 } },
    { [CARD_PATH]: json({ ok: true }), [OLD_PATH]: json({ ok: true }), [UCP_PATH]: json({ ok: true }) },
  ])('skips a site without an agent card: %o', async (files) => {
    await expect(run(files)).resolves.toEqual(NO_CARD);
  });

  it('skips a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('ap2', [CARD_PATH, OLD_PATH, UCP_PATH])).resolves.toEqual(NO_CARD);
  });

  it.each<[Record<string, Canned>, string]>([
    [{ [CARD_PATH]: { status: 503 } }, CARD_PATH],
    [{ [CARD_PATH]: PLAIN, [UCP_PATH]: { status: 503 } }, UCP_PATH],
    [{ [UCP_PATH]: { status: 503 } }, UCP_PATH],
  ])('cannot judge when a file cannot be read and nothing passes: %o', async (files, path) => {
    await expect(run(files)).rejects.toThrow(`https://a.test${path} answered 503`);
  });
});
