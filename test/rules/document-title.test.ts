import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('document-title', html);

const titled = (title: string) => ({ status: 'pass', message: `the title is "${title}"` });
const none = { status: 'fail', message: 'the page has no <title>' };
const empty = { status: 'fail', message: 'the <title> is empty' };

describe('document-title', () => {
  it('passes one title with text', async () => {
    await expect(run('<html><head><title> A &amp; B </title></head></html>')).resolves.toEqual(titled('A & B'));
  });

  it('cuts a long title short in the message', async () => {
    await expect(run(`<title>${'a'.repeat(201)}</title>`)).resolves.toEqual(titled(`${'a'.repeat(200)}...`));
  });

  it('warns about two titles', async () => {
    await expect(run('<head><title>One</title><title>Two</title></head>')).resolves.toEqual({
      status: 'warn', message: 'the page has 2 <title> elements, the first "One"',
    });
  });

  it('counts an unclosed title that holds the next one', async () => {
    await expect(run('<head><title>One<title>Two</title></head>')).resolves.toEqual({
      status: 'warn', message: 'the page has 2 <title> elements, the first "One"',
    });
  });

  it.each(['<head></head><body></body>', '', '<svg><title>icon</title></svg>',
    '<head></head><body><title>late</title></body>', '<template><title>t</title></template>',
    '<head><svg><title>icon</title></svg></head>'])('fails %s', async (html) => {
    await expect(run(html)).resolves.toEqual(none);
  });

  it.each(['<head><title></title></head>', '<title> \n </title>',
    '<head><title></head><body><h1>H</h1></body>', '<title><h1>H</h1>'])('fails %s', async (html) => {
    await expect(run(html)).resolves.toEqual(empty);
  });

  it('takes no text from what an unclosed title holds', async () => {
    await expect(run('<head><title>T</head><body><h1>H</h1></body>')).resolves.toEqual(titled('T'));
  });
});
