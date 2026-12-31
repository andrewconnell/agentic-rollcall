import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';
import { md, PAGE } from './copy.ts';

const judge = (html: string, markdown: string) =>
  judgePage('markdown-parity', html, {}, { url: PAGE, files: { '/a.md': md(markdown) } });

// `count` different words, each block of ten a paragraph
const words = (count: number, from = 0): string[] => Array.from({ length: count }, (_, index) => `w${from + index}`);
const paragraphs = (all: string[]): string[] =>
  Array.from({ length: Math.ceil(all.length / 10) }, (_, index) => all.slice(index * 10, index * 10 + 10).join(' '));
const asHtml = (all: string[]): string => `<main>${paragraphs(all).map((each) => `<p>${each}</p>`).join('')}</main>`;
const asMarkdown = (all: string[]): string => paragraphs(all).join('\n\n');

const ALL = words(200);

describe('markdown-parity', () => {
  it('passes markdown that holds the text of the page', async () => {
    await expect(judge(asHtml(ALL), asMarkdown(ALL))).resolves.toEqual({
      status: 'pass', message: `${PAGE}.md lacks 0% of the 200 words of the page's content`,
    });
  });

  it.each([
    [20, 'pass', 10], [21, 'warn', 11], [180, 'warn', 90], [181, 'fail', 91],
  ])('judges %i missing words of 200 as %s', async (missing, status, share) => {
    const result = await judge(asHtml(ALL), asMarkdown(ALL.slice(0, 200 - missing)));
    expect(result.status).toBe(status);
    expect(result.message).toContain(`lacks ${share}% of the 200 words`);
  });

  it('quotes the start of the first long stretch that is missing', async () => {
    const { message } = await judge(asHtml(ALL), asMarkdown(ALL.filter((_, index) => index < 40 || index >= 80)));
    expect(message).toBe(`${PAGE}.md lacks 20% of the 200 words of the page's content, such as "w40 w41 w42 w43 w44 w45 w46 w47"`);
  });

  it('quotes nothing when no stretch of 8 words is missing', async () => {
    const some = ALL.filter((_, index) => index % 10 > 3);
    await expect(judge(asHtml(ALL), asMarkdown(some))).resolves.toEqual({
      status: 'warn', message: `${PAGE}.md lacks 40% of the 200 words of the page's content`,
    });
  });

  const steps = (count: number, say: (index: number) => string): string[] =>
    Array.from({ length: count }, (_, index) => say(index));

  it.each([
    ['numbered steps', '1. ', 60, 0],
    ['prose and numbered steps', '2) ', 40, 6],
    ['bulleted tasks', '- [ ] ', 40, 0],
    ['nested quoted items', '> - 1. ', 40, 0],
  ])('passes identical %s', async (_, marker, count, prose) => {
    const items = steps(count, (index) => `Select item ${index}`);
    const intro = steps(prose, (index) => `${words(12, index * 12).join(' ')}.`);
    const html = `<main>${intro.map((each) => `<p>${each}</p>`).join('')}<ol>${items.map((each) => `<li>${each}</li>`).join('')}</ol></main>`;
    const markdown = `${intro.join('\n\n')}\n\n${items.map((each) => `${marker}${each}`).join('\n')}`;
    await expect(judge(html, markdown)).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('lacks 0%') });
  });

  it('passes numbers that the page writes as text and the markdown as a list', async () => {
    const items = steps(40, (index) => `${index + 1}. Select the item`);
    const html = `<main>${items.map((each) => `<p>${each}</p>`).join('')}</main>`;
    await expect(judge(html, items.join('\n'))).resolves.toMatchObject({ status: 'pass' });
  });

  it('passes words that elements hold with no white space between them', async () => {
    const entries = steps(40, (index) => String(index));
    const html = `<main>${entries.map((n) => `<h3><code>field${n}</code><span>string</span><span>required</span></h3><p>Item ${n} name.</p>`).join('')}</main>`;
    const markdown = entries.map((n) => `### \`field${n}\` string required\n\nItem ${n} name.`).join('\n\n');
    await expect(judge(html, markdown)).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    ['inline', (line: string, n: number) => `<span><span class="ln">${n}</span><span>${line}\n</span></span>`],
    ['inline, by their style', (line: string, n: number) => `<span><span style="-webkit-user-select:none;user-select: none">${n}</span><span>${line}\n</span></span>`],
    ['in a table', (line: string) => `<span>${line}\n</span>`],
  ])('does not count the line numbers of Hugo, %s', async (name, row) => {
    const code = steps(60, (index) => `call step${index} now`);
    const numbers = name === 'in a table'
      ? `<table class="lntable"><tr><td><pre>${code.map((_, n) => `<span class="lnt">${n + 1}\n</span>`).join('')}</pre></td></tr></table>` : '';
    const html = `<main>${numbers}<pre><code>${code.map((line, n) => row(line, n + 1)).join('')}</code></pre></main>`;
    await expect(judge(html, `\`\`\`\n${code.join('\n')}\n\`\`\``)).resolves.toMatchObject({
      status: 'pass', message: expect.stringContaining('lacks 0%'),
    });
  });

  it('warns, not fails, when nearly all words are missing but the markdown is a tenth as long', async () => {
    await expect(judge(asHtml(ALL), asMarkdown(words(20, 1000)))).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('lacks 100%'),
    });
  });

  it('passes a short markdown version that lacks little', async () => {
    const html = asHtml(ALL).replace('</main>', `<p>${'<b class="x"></b>'.repeat(5)}${'.'.repeat(5000)}</p></main>`);
    await expect(judge(html, asMarkdown(ALL))).resolves.toMatchObject({ status: 'pass' });
  });

  it.each(['section id="pagination"', 'div id="x" class="y"', 'h3 id="feedback"', 'h2 id="pagination"'])(
    'counts what <%s> holds', async (open) => {
      const html = `<main><p>${words(100).join(' ')}</p><${open}>${words(100, 100).join(' ')}</${open.split(' ')[0]}></main>`;
      await expect(judge(html, asMarkdown(words(100)))).resolves.toMatchObject({
        message: expect.stringContaining('of the 200 words'),
      });
    });

  it('leaves out a block that only its id names', async () => {
    const html = `<main><p>${words(100).join(' ')}</p><div id="feedback">${words(100, 100).join(' ')}</div></main>`;
    await expect(judge(html, asMarkdown(words(100)))).resolves.toMatchObject({ status: 'pass' });
  });

  it('passes markdown with the sections in another order, and more of them', async () => {
    const markdown = asMarkdown([...words(100, 100), ...words(100), ...words(300, 500)]);
    await expect(judge(asHtml(ALL), markdown)).resolves.toMatchObject({ status: 'pass' });
  });

  it('passes markdown that differs only in form', async () => {
    const html = `<header>Products Pricing Company</header><div class="cookie-banner">We use cookies. Accept all of them now.</div>
      <nav class="breadcrumbs">Home Docs Start</nav><aside>Sidebar menu of many pages here</aside>
      <main><a class="sr-only">Skip to the main content now</a>
      <div class="theme-doc-toc-mobile">On this page: Setup, Usage, Limits, Errors</div>
      <ul class="toc"><li>Contents entry one two three</li></ul>
      <div class="tableOfContents_x1">Jump to another part of the text</div>
      <h1>Setup guide for the “client”<a class="headerlink">¶</a></h1>
      <p>Install the <a href="/sdk">software development kit</a> first — it can't run without it, and see the
      <strong>release notes</strong> for the versions that work with your platform today.</p>
      <p hidden>Hidden text that no reader of the page ever sees at all.</p>
      <p style="display:none">Another hidden text that no reader sees on the page.</p>
      <ul role="tablist"><li role="tab">Node Package Manager</li><li role="tab">Yarn Berry Edition</li></ul>
      <div role="tabpanel"><pre><span class="token">npm</span> <span>install</span> client-library --save-dev<br>npm run build</pre></div>
      <div role="tabpanel" hidden><pre>yarn add client-library</pre></div>
      <button>Copy the code to the clipboard</button><form>Was this page helpful to you? Yes No</form>
      <select><option>Version two of the docs</option></select><svg><title>An icon of a clipboard</title></svg>
      <table><tr><th>Name</th><th>Type</th><th>What it does</th></tr>
      <tr><td><code>timeout</code></td><td>number</td><td>How long to wait for the server to answer.</td></tr></table>
      <div class="pagination-nav">Previous page Next page of the guide</div>
      <div class="feedback">Tell us what you think about this</div>
      <div data-markdown-ignore>Sponsored by our very kind friends and partners</div>
      <div role="navigation">Edit this page on the code host</div></main>
      <footer>Copyright by the company, all rights reserved worldwide</footer>`;
    const markdown = `---\ntitle: Setup guide for the "client"\n---\n
Install the [software development kit](/sdk) first -- it can’t run without it, and see the
**release notes** for the versions that work with your platform today.

\`\`\`bash
npm install client-library --save-dev
npm run build
\`\`\`

\`\`\`bash
yarn add client-library
\`\`\`

| Name      | Type   | What it does                              |
|-----------|--------|-------------------------------------------|
| \`timeout\` | number | How long to wait for the server to answer. |
`;
    const filler = words(60);
    const full = html.replace('</main>', `${asHtml(filler).slice(6, -7)}</main>`);
    const result = await judge(full, `${markdown}\n${asMarkdown(filler)}`);
    expect(result).toEqual({ status: 'pass', message: expect.stringContaining('lacks 0% of') });
  });

  it('does not count reference links, or a title that only the front matter gives, as missing', async () => {
    const html = `<main><h1>Zero one two three four</h1><pre>a b c d</pre>
      <p>${words(200).map((word, n) => (n % 2 ? `<a href="/x">${word}</a>` : word)).join(' ')}</p></main>`;
    const markdown = `---\ntitle: Zero one two three four\n---\n\n\`\`\`yaml\na b c d\n\`\`\`\n\n${
      words(200).map((word, n) => (n % 2 ? `[${word}][ref]` : word)).join(' ')}\n\n[ref]: /x`;
    await expect(judge(html, markdown)).resolves.toMatchObject({ message: expect.stringContaining('lacks 0% of') });
  });

  it('passes Japanese text without spaces that differs only in form', async () => {
    const sentence = 'このクライアントはサーバーに接続して、結果を読み取ります。';
    const html = `<nav>ホーム 製品 料金</nav><main><h1>設定ガイド</h1>${`<p>${sentence}<a href="/x">詳しくはこちら</a>をご覧ください。</p>`.repeat(5)}</main>`;
    const markdown = `# 設定ガイド\n\n${`${sentence}\n[詳しくは こちら](/x)をご覧ください。\n\n`.repeat(5)}`;
    await expect(judge(html, markdown)).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('lacks 0% of') });
  });

  it('fails Japanese markdown that lacks most of the text', async () => {
    const html = `<main><p>${'このクライアントはサーバーに接続して、結果を読み取ります。'.repeat(3)}${'設定は環境変数から読み込まれ、値がない場合は既定値が使われます。'.repeat(8)}</p></main>`;
    await expect(judge(html, '# このクライアント')).resolves.toMatchObject({ status: 'fail' });
  });

  it('fails markdown with only a title', async () => {
    await expect(judge(asHtml(ALL), '# A title of some words')).resolves.toMatchObject({
      status: 'fail', message: expect.stringContaining('lacks 100% of the 200 words'),
    });
  });

  it('warns, not fails, when the markdown links its next part', async () => {
    const markdown = `${asMarkdown(ALL.slice(0, 10))}\n\n[Next page](${PAGE}.md?page=2)`;
    await expect(judge(asHtml(ALL), markdown)).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('; it links a next part'),
    });
  });

  it.each([
    ['the only article', '<div>x y z one two three four five</div><article>', '</article>'],
    ['the only main role', '<div>x y z one two three four five</div><div role="main">', '</div>'],
    ['the body without either', '<div>', '</div>'],
  ])('takes %s for the content', async (_, before, after) => {
    const html = `${before}${asHtml(ALL).slice(6, -7)}${after}`;
    await expect(judge(html, asMarkdown(ALL))).resolves.toMatchObject({ status: 'pass' });
  });

  it('takes the body when there are two articles, and does not count a hidden main', async () => {
    const html = `<main hidden>gone</main><article>${asHtml(words(100))}</article><article>${asHtml(words(100, 100))}</article>`;
    await expect(judge(html, asMarkdown(words(100)))).resolves.toMatchObject({
      status: 'warn', message: expect.stringContaining('lacks 50% of the 200 words'),
    });
  });

  it.each([
    ['a page that is the shell of a script', '<div id="root"></div><script>render()</script>'],
    ['99 words', asHtml(words(99))],
  ])('skips %s', async (_, html) => {
    await expect(judge(html, '# a')).resolves.toMatchObject({
      status: 'skip', message: expect.stringContaining('fewer than 100'),
    });
  });

  it('judges 100 words', async () => {
    await expect(judge(asHtml(words(100)), '# a')).resolves.toMatchObject({ status: 'fail' });
  });

  it('skips a page without a markdown version', async () => {
    await expect(judgePage('markdown-parity', asHtml(ALL), {}, { url: PAGE })).resolves.toEqual({
      status: 'skip', message: `${PAGE} has no markdown version`,
    });
  });

  describe('with the complete markdown of an article', () => {
    const article = asHtml(ALL).slice(6, -7);
    const links = (count: number): string =>
      `<ul>${steps(count, (n) => `<li><a href="/${n}">Entry ${n} of the long menu</a></li>`).join('')}</ul>`;
    const comments = steps(20, (n) => `<article class="comment"><p>${words(40, 1000 + n * 40).join(' ')}</p></article>`).join('');
    const teasers = steps(10, (n) => `<div><a href="/${n}">A post</a><p>${words(50, 3000 + n * 50).join(' ')}</p></div>`).join('');

    it.each([
      ['a sidebar of 300 links and no landmarks', `<body><div class="sidebar">${links(300)}</div><div class="content">${article}</div></body>`],
      ['a book with its summary', `<body><div class="book with-summary"><div class="book-summary">${links(300)}<p>${words(300, 5000).join(' ')}</p></div><div class="book-body">${article}</div></div></body>`],
      ['a main with a sidebar and the only article', `<main><div class="sidebar">${links(300)}</div><article>${article}</article></main>`],
      ['20 comments after the article', `<main><article>${article}</article><div id="comments">${comments}</div></main>`],
      ['related posts after the article', `<main><article>${article}</article><section class="related-posts">${teasers}</section></main>`],
      ['related posts in a class of two words', `<main>${article}<div class="postRelated">${teasers}</div></main>`],
      ['text around the only article', `<main><p>${words(500, 7000).join(' ')}</p><article>${article}</article></main>`],
      ['a menu that only its links tell', `<main><div class="x1">${links(300)}</div>${article}</main>`],
    ])('passes %s', async (_, html) => {
      await expect(judge(html, asMarkdown(ALL))).resolves.toEqual({
        status: 'pass', message: `${PAGE}.md lacks 0% of the 200 words of the page's content`,
      });
    });
  });

  it.each([
    'div class="has-sidebar"', 'div class="lg:sidebar:x"', 'div class="stock shared"', 'section id="comments"',
    'div class="section" id="share-a-file"', 'span class="hljs-comment"',
  ])('counts what <%s> holds', async (open) => {
    const html = `<main><p>${words(100).join(' ')}</p><${open}>${words(100, 100).join(' ')}</${open.split(' ')[0]}></main>`;
    await expect(judge(html, asMarkdown(words(100)))).resolves.toMatchObject({
      message: expect.stringContaining('of the 200 words'),
    });
  });

  it('counts what an element with the page\'s title holds, whatever its class says', async () => {
    const html = `<body><div class="layout sidebar-left"><h1>Title</h1>${asHtml(ALL).slice(6, -7)}</div></body>`;
    await expect(judge(html, '# Title')).resolves.toMatchObject({ status: 'fail' });
  });

  it('leaves the words of links out, but reads their neighbours with them', async () => {
    const html = `<main><p>${words(120).join(' ')} see <a href="/x">the long guide of it</a> now</p><a name="b">x</a></main>`;
    await expect(judge(html, `${words(120).join(' ')} see [the long guide of it](/x) now x`)).resolves.toMatchObject({
      status: 'pass', message: expect.stringContaining('lacks 0% of the 123 words'),
    });
    await expect(judge(html, `${words(120).join(' ')} see now`)).resolves.toMatchObject({ status: 'pass' });
    // a link does not part a word
    await expect(judge(`<main><p>${words(120).join(' ')} type<a href="/x">s</a> a b c</p></main>`,
      `${words(120).join(' ')} [types](/x) a b c`)).resolves.toMatchObject({ message: expect.stringContaining('lacks 0%') });
  });

  it('compares large texts quickly', async () => {
    const start = Date.now();
    await judge(asHtml(words(100_000)), asMarkdown(words(100_000)));
    await judge(`<p>${'['.repeat(100_000)}${asHtml(words(100))}`, '['.repeat(100_000) + ']['.repeat(100_000));
    await judge(`<main>${'<div class="a"><h1>x</h1>'.repeat(20_000)}${'<a href="/x">y '.repeat(20_000)}</main>`, '# a');
    expect(Date.now() - start).toBeLessThan(5000);
  });
});
