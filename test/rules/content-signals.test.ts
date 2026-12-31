import { describe, expect, it } from 'vitest';
import { judge } from './context.ts';

const URL_ = 'https://a.test/robots.txt';
const robots = (body: string) => judge('content-signals', { '/robots.txt': { body } });

describe('content-signals', () => {
  it.each(['Content-Signal: ai-train=no', 'content-usage: /blog/ train-ai=n'])('passes %s', async (line) => {
    expect(await robots(`${line}\nUser-agent: *\nAllow: /`)).toEqual({
      status: 'pass', message: `${URL_} states a preference: ${line.replace('content-usage', 'Content-Usage')}`,
    });
  });

  it('warns when no line gives a preference', async () => {
    expect(await robots('Content-Signal: ai-train=maybe\nContent-Usage: Train-AI=n')).toEqual({
      status: 'warn', message: `no preference could be read from ${URL_}: Content-Signal: ai-train=maybe`,
    });
  });

  it('fails with no such line', async () => {
    expect(await robots('User-agent: *\nAllow: /')).toEqual({
      status: 'fail', message: `${URL_} has no Content-Signal or Content-Usage line`,
    });
  });

  it('fails with no robots.txt, or HTML in its place', async () => {
    expect(await judge('content-signals', {})).toEqual({ status: 'fail', message: `no usage statement: ${URL_} answered 404` });
    expect(await judge('content-signals', { '/robots.txt': { body: '<!doctype html><p>hi', type: 'text/html' } }))
      .toEqual({ status: 'fail', message: `no usage statement: ${URL_} is HTML, not a text file` });
  });

  it('does not judge a server that fails', async () => {
    await expect(judge('content-signals', { '/robots.txt': { status: 503 } })).rejects.toThrow('503');
  });
});
