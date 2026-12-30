import { describe, expect, it } from 'vitest';
import { judge } from './context.ts';

const run = (bot: number, plain: number) => judge('bot-http-access', {
  '/': (agent) => ({ status: agent === 'GPTBot' ? bot : plain }),
});

describe('bot-http-access', () => {
  it('passes a bot that is answered', async () => {
    await expect(run(200, 200)).resolves.toEqual({
      status: 'pass', message: 'https://a.test/ answered GPTBot with 200',
    });
    await expect(run(399, 500)).resolves.toMatchObject({ status: 'pass' });
  });

  it('fails a bot that is refused while others are not', async () => {
    await expect(run(403, 200)).resolves.toEqual({
      status: 'fail', message: 'https://a.test/ answered GPTBot with 403 and a plain request with 200',
    });
  });

  it('skips when the plain request fails too', async () => {
    await expect(run(400, 503)).resolves.toEqual({
      status: 'skip', message: 'https://a.test/ fails for every client: 400 to GPTBot, 503 to a plain request',
    });
  });

  it('cannot judge a failed request', async () => {
    await expect(judge('bot-http-access', { '/': new Error('reset') })).rejects.toThrow('reset');
  });
});
