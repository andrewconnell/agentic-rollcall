// Either way of writing a preference counts, wherever its line stands.
import { cut, type Check } from '../own/check.ts';
import { readRobots, signalsOf, usageOf } from '../own/robots.ts';

const KINDS = new Map([
  ['content-signal', { name: 'Content-Signal', read: signalsOf }],
  ['content-usage', { name: 'Content-Usage', read: usageOf }],
]);

export const contentSignals: Check = {
  rule: 'content-signals',
  judges: 'site',
  async run(ctx) {
    const { url, lines, why } = await readRobots(ctx);
    if (why !== null) return { status: 'fail', message: `no usage statement: ${url} ${why}` };
    const found = lines.flatMap(({ key, value }) => {
      const kind = KINDS.get(key);
      return kind === undefined
        ? [] : [{ line: `${kind.name}: ${cut(value)}`, stated: kind.read(value).length > 0 }];
    });
    const stated = found.find((each) => each.stated);
    if (stated !== undefined) return { status: 'pass', message: `${url} states a preference: ${stated.line}` };
    return found.length > 0
      ? { status: 'warn', message: `no preference could be read from ${url}: ${found[0]!.line}` }
      : { status: 'fail', message: `${url} has no Content-Signal or Content-Usage line` };
  },
};
