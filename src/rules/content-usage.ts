// The preference can stand in robots.txt or in the header of a response, so the
// home page is asked for only when robots.txt gives none.
import { headerAsFound, homeHeaders, type Check } from '../own/check.ts';
import { readRobots, usageOf } from '../own/robots.ts';

export const contentUsage: Check = {
  rule: 'content-usage',
  judges: 'site',
  async run(ctx) {
    const { url, lines, why } = await readRobots(ctx);
    const written = lines.filter(({ key }) => key === 'content-usage');
    const stated = written.find(({ value }) => usageOf(value).length > 0);
    const states = (where: string, value: string) => (
      { status: 'pass' as const, message: `${where} states a preference: ${headerAsFound('Content-Usage', value)}` });
    if (stated !== undefined) return states(url, stated.value);
    const home = await homeHeaders(ctx);
    const header = home.headers.get('content-usage');
    if (header !== null && usageOf(header).length > 0) return states(home.url, header);
    const unread = written.length > 0 ? [url, written[0]!.value] : header === null ? null : [home.url, header];
    if (unread !== null) {
      return {
        status: 'warn',
        message: `no preference could be read from ${unread[0]}: ${headerAsFound('Content-Usage', unread[1]!)}`,
      };
    }
    return {
      status: 'fail',
      message: why === null
        ? `no Content-Usage line in ${url} and no Content-Usage header on ${home.url}`
        : `no Content-Usage header on ${home.url}, and no usable robots.txt: ${url} ${why}`,
    };
  },
};
