// Whether a site sends bots cannot be seen from outside, so a site without a
// key directory is not judged.
import { cut, notTextFile, readJson, typeOf, type Check } from '../own/check.ts';
import { readFile } from '../own/files.ts';
import { isObject } from '../adapters/shared.ts';

const TYPE = 'application/http-message-signatures-directory+json';

export const webBotAuth: Check = {
  rule: 'web-bot-auth',
  judges: 'site',
  async run(ctx) {
    const response = await readFile(ctx, '/.well-known/http-message-signatures-directory');
    if (notTextFile(response) !== null) {
      return { status: 'skip', message: 'no key directory, which only a site that sends bots needs' };
    }
    const { url } = response;
    const directory = readJson(response)?.value;
    if (!isObject(directory) || !Array.isArray(directory.keys)) {
      return { status: 'warn', message: `${url} is not a JSON object with a keys array` };
    }
    if (!directory.keys.some((key) => isObject(key) && typeof key.kty === 'string')) {
      return { status: 'fail', message: `${url} has no key with a string kty` };
    }
    const type = typeOf(response);
    return type === TYPE
      ? { status: 'pass', message: `${url} publishes keys` }
      : { status: 'warn', message: `${url} publishes keys as ${cut(type) || 'no media type'}, not as ${TYPE}` };
  },
};
