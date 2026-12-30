import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const run = (html: string) => judgePage('semantic-landmarks', html);

const passed = { status: 'pass', message: 'the page marks its main content' };
const failed = { status: 'fail', message: 'the page has no <main> element and no role="main"' };

describe('semantic-landmarks', () => {
  it.each(['<main>x</main>', '<MAIN></MAIN>', '<div role="main">', '<div ROLE=" MAIN region">',
    '<body><div><main>x'])('passes %s', async (html) => {
    await expect(run(html)).resolves.toEqual(passed);
  });

  it.each(['', '<nav></nav><div role="navigation">', '<template><main></main></template>',
    '<noscript><main></main></noscript>', '<div class="main">',
    '<div role="region main">'])('fails %s', async (html) => {
    await expect(run(html)).resolves.toEqual(failed);
  });
});
