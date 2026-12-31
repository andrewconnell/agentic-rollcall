import { describe, expect, it } from 'vitest';
import { judge, SITE } from './context.ts';

const URL_ = 'https://a.test/robots.txt';
const site = (body: string, header?: string) => judge('content-usage', {
  '/robots.txt': { body }, '/': header === undefined ? {} : { headers: { 'content-usage': header } },
});

describe('content-usage', () => {
  it('passes a line in robots.txt without asking for the home page', async () => {
    const files = { '/robots.txt': { body: 'User-agent: *\nContent-Usage: train-ai=n' }, '/': new Error('down') };
    expect(await judge('content-usage', files)).toEqual({
      status: 'pass', message: `${URL_} states a preference: Content-Usage: train-ai=n`,
    });
  });

  it('passes the header of the home page', async () => {
    expect(await site('', 'train-ai=n')).toEqual({
      status: 'pass', message: `${SITE} states a preference: Content-Usage: train-ai=n`,
    });
    const files = { '/': { headers: { 'content-usage': 'search=y' } } };
    expect((await judge('content-usage', files)).status).toBe('pass');
  });

  it('warns when a line or a header gives no preference', async () => {
    expect(await site('Content-Usage: ai-train=n')).toEqual({
      status: 'warn', message: `no preference could be read from ${URL_}: Content-Usage: ai-train=n`,
    });
    expect(await site('Content-Signal: ai-train=no', 'all')).toEqual({
      status: 'warn', message: `no preference could be read from ${SITE}: Content-Usage: all`,
    });
  });

  it('fails when neither exists', async () => {
    expect(await site('Content-Signal: ai-train=no')).toEqual({
      status: 'fail', message: `no Content-Usage line in ${URL_} and no Content-Usage header on ${SITE}`,
    });
  });

  it('fails with no robots.txt, or HTML in its place, and no header', async () => {
    expect(await judge('content-usage', { '/': {} })).toEqual({
      status: 'fail', message: `no Content-Usage header on ${SITE}, and no usable robots.txt: ${URL_} answered 404`,
    });
    const files = { '/robots.txt': { body: '<!doctype html><p>hi', type: 'text/html' }, '/': {} };
    expect((await judge('content-usage', files)).message).toContain('is HTML, not a text file');
  });

  it('does not judge a server that fails', async () => {
    await expect(judge('content-usage', { '/robots.txt': { status: 503 } })).rejects.toThrow('503');
    await expect(judge('content-usage', { '/': { status: 503 } })).rejects.toThrow('503');
  });
});
