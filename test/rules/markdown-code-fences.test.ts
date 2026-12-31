import { describe, expect, it } from 'vitest';
import { judgeCopy, PAGE } from './copy.ts';
import { judgePage } from './context.ts';

const judge = (text: string) => judgeCopy('markdown-code-fences', text);

describe('markdown-code-fences', () => {
  it.each([
    ['no fence', '# a', 0],
    ['closed fences', '# a\n```js\nx\n```\n~~~\ny\n~~~', 2],
    ['a longer fence around a shorter one', '# a\n````md\n```js\n````', 1],
    ['fences in a list and a quote', '# a\n\n1. step\n\n   ```sh\n   x\n   ```\n\n> ```\n> y\n> ```\n', 2],
    ['a quote that ends its fence', '# a\n> ```\n> y\n\ntext', 1],
    ['Windows line ends and front matter', '---\r\ntitle: a\r\n---\r\n# a\r\n```js\r\nx\r\n```\r\n', 1],
    ['indented fences in components', '# a\n<Tabs>\n  <Tab title="x">\n    ```js\n    y\n    ```\n  </Tab>\n</Tabs>', 1],
  ])('passes %s', async (_, text, count) => {
    await expect(judge(text)).resolves.toEqual({
      status: 'pass', message: `${PAGE}.md leaves no code fence open; it has ${count}`,
    });
  });

  it('fails with the line of the fence that stays open', async () => {
    await expect(judge('# a\n```markdown\n```js\nx\n```\ntext\n```')).resolves.toEqual({
      status: 'fail', message: `${PAGE}.md opens a code fence at line 7 and never closes it`,
    });
  });

  it('warns when the open fence is indented like a code block', async () => {
    await expect(judge('# a\ntext\n    ```\nx')).resolves.toEqual({
      status: 'warn',
      message: `${PAGE}.md has an open fence at line 3, indented so far that it may be a code block`,
    });
  });

  it.each(['# a\n- ```\nx', '# a\n1. step\n\n   ```sh\n   x\n\ntext'])('warns about the open fence of a list item in %j', async (text) => {
    const line = text.split('\n').findIndex((each) => each.includes('```')) + 1;
    await expect(judge(text)).resolves.toEqual({
      status: 'warn',
      message: `${PAGE}.md opens a code fence at line ${line} in a list item and does not close it there`,
    });
  });

  it('fails for a certain open fence after a doubtful one that was closed', async () => {
    await expect(judge('# a\ntext\n    ```\n    ```\n```\nx')).resolves.toMatchObject({ status: 'fail' });
  });

  it('skips a page without a markdown version', async () => {
    await expect(judgePage('markdown-code-fences', '<p>a</p>', {}, { url: PAGE })).resolves.toMatchObject({ status: 'skip' });
  });
});
