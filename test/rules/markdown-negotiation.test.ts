import { describe, expect, it } from 'vitest';
import { judgePage, SITE, type Answer } from './context.ts';

const HTML = '<!doctype html><title>a</title>';
const run = (answer: Answer | Error) => judgePage('markdown-negotiation', HTML, {}, { files: { '/': answer } });

describe('markdown-negotiation', () => {
  it('passes markdown under its media type', async () => {
    await expect(run({ body: '# T', type: 'text/markdown' })).resolves.toEqual({
      status: 'pass', message: `${SITE} answers a request for text/markdown with markdown`,
    });
  });

  it.each([
    ['text/plain', 'text/plain'], ['', 'no media type'],
  ])('warns on markdown served as %j', async (type, named) => {
    await expect(run({ body: '# T', type })).resolves.toEqual({
      status: 'warn', message: `${SITE} answers a request for text/markdown with markdown as ${named}`,
    });
  });

  it.each([
    [{ body: HTML, type: 'text/html' }, '200 and text/html'],
    [{ status: 406, type: '' }, '406 and no media type'],
  ])('fails %o', async (answer, named) => {
    await expect(run(answer)).resolves.toEqual({
      status: 'fail', message: `${SITE} answers a request for text/markdown without markdown: ${named}`,
    });
  });

  it('asks the address that the page is served from', async () => {
    await expect(judgePage('markdown-negotiation', HTML, {}, {
      url: `${SITE}a`, response: { finalUrl: `${SITE}b` }, files: { '/b': { body: '# T', type: 'text/markdown' } },
    })).resolves.toMatchObject({ status: 'pass' });
  });

  it('cannot judge a busy server', async () => {
    await expect(run({ status: 429 })).rejects.toThrow('answered 429');
  });
});
