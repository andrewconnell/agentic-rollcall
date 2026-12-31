import { describe, expect, it } from 'vitest';
import { HUGE, judge, type Canned } from './context.ts';
import { judgeShell } from './shell.ts';

const PATH = '/.well-known/http-message-signatures-directory';
const URL_ = `https://a.test${PATH}`;
const TYPE = 'application/http-message-signatures-directory+json';
const run = (answer: Canned) => judge('web-bot-auth', { [PATH]: answer });
const directory = (value: unknown, type = TYPE) => ({ body: JSON.stringify(value), type });

describe('web-bot-auth', () => {
  it('passes a key directory of the right media type', async () => {
    await expect(run(directory({ keys: [null, { kty: 'OKP' }] }, `${TYPE}; charset=utf-8`))).resolves.toEqual({
      status: 'pass', message: `${URL_} publishes keys`,
    });
  });

  it('warns about another media type', async () => {
    await expect(run(directory({ keys: [{ kty: 'OKP' }] }, 'application/json'))).resolves.toEqual({
      status: 'warn', message: `${URL_} publishes keys as application/json, not as ${TYPE}`,
    });
    await expect(run({ body: '{"keys":[{"kty":"OKP"}]}', type: '' })).resolves.toMatchObject({
      status: 'warn', message: `${URL_} publishes keys as no media type, not as ${TYPE}`,
    });
  });

  it.each(['', 'ok', '[]', '{}', '{"keys":{}}'])('warns about a 200 of %j', async (body) => {
    await expect(run({ body })).resolves.toEqual({
      status: 'warn', message: `${URL_} is not a JSON object with a keys array`,
    });
  });

  it.each([[[]], [[{ kty: 1 }, 'key']]])('fails a directory with no key: %j', async (keys) => {
    await expect(run(directory({ keys }))).resolves.toEqual({
      status: 'fail', message: `${URL_} has no key with a string kty`,
    });
  });

  it.each([{ status: 404 }, { status: 403 }, { body: '<head>', type: 'text/html' }])(
    'does not judge a site without a directory: %o', async (answer) => {
      await expect(run(answer)).resolves.toEqual({
        status: 'skip', message: 'no key directory, which only a site that sends bots needs',
      });
    });

  it('does not judge a site that answers its HTML shell for every address', async () => {
    await expect(judgeShell('web-bot-auth', [PATH])).resolves.toMatchObject({ status: 'skip' });
  });

  it('cannot judge a busy server, a failed request or a large file', async () => {
    await expect(run({ status: 503 })).rejects.toThrow(`${URL_} answered 503`);
    await expect(run(new Error('reset'))).rejects.toThrow('reset');
    await expect(run(HUGE)).rejects.toThrow('is larger than 5 MB');
  });
});
