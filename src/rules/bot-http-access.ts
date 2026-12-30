import type { Check } from '../own/check.ts';

const BOT = 'GPTBot';

export const botHttpAccess: Check = {
  rule: 'bot-http-access',
  judges: 'site',
  async run({ site, fetcher }) {
    const bot = (await fetcher.get(site, { userAgent: BOT })).status;
    if (bot < 400) return { status: 'pass', message: `${site} answered ${BOT} with ${bot}` };
    const plain = (await fetcher.get(site)).status;
    return plain >= 400
      ? { status: 'skip', message: `${site} fails for every client: ${bot} to ${BOT}, ${plain} to a plain request` }
      : { status: 'fail', message: `${site} answered ${BOT} with ${bot} and a plain request with ${plain}` };
  },
};
