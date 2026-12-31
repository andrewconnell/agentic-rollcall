import { requireAnswer, type Check } from '../own/check.ts';

export const BOT = 'GPTBot';

export const botHttpAccess: Check = {
  rule: 'bot-http-access',
  judges: 'site',
  async run({ site, fetcher }) {
    const answer = await fetcher.get(site, { userAgent: BOT });
    requireAnswer(answer, BOT);
    const bot = answer.status;
    if (bot < 400) return { status: 'pass', message: `${site} answered ${BOT} with ${bot}` };
    const plain = (await fetcher.get(site)).status;
    return plain >= 400
      ? { status: 'skip', message: `${site} fails for every client: ${bot} to ${BOT}, ${plain} to a plain request` }
      : {
        status: 'fail',
        message: `${site} answered ${BOT} with ${bot} and a plain request with ${plain}. The request used the name of `
          + 'the crawler from an address that is not its own, so a site that admits only the verified crawler refuses it',
      };
  },
};
