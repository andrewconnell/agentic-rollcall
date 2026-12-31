import { cut, typeOf, type Check } from '../own/check.ts';
import { negotiated } from '../own/markdown.ts';

export const markdownNegotiation: Check = {
  rule: 'markdown-negotiation',
  judges: 'page',
  async run(page, ctx) {
    const url = page.response.finalUrl;
    const { response, kind } = await negotiated(ctx, url);
    const type = cut(typeOf(response)) || 'no media type';
    const asked = `${url} answers a request for text/markdown`;
    if (kind === 'typed') return { status: 'pass', message: `${asked} with markdown` };
    return kind === 'untyped'
      ? { status: 'warn', message: `${asked} with markdown as ${type}` }
      : { status: 'fail', message: `${asked} without markdown: ${response.status} and ${type}` };
  },
};
