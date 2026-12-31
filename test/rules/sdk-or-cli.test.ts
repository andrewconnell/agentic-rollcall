import { describe, expect, it } from 'vitest';
import { CHECKS } from '../../src/rules/index.ts';
import { context, HUGE, judge, MB, SITE, type Canned } from './context.ts';

const html = (body: string): Canned => ({ body: `<!doctype html><body>${body}</body>`, type: 'text/html' });
const txt = (body: string): Canned => ({ body, type: 'text/plain' });
const run = (home: string, files: Record<string, Canned> = {}, pages = [SITE]) =>
  judge('sdk-or-cli', { '/': html(home), ...files }, SITE, pages);
const DOCS = html('<pre>x = 1</pre>');
const asked = async (files: Record<string, Canned>, pages = [SITE]) => {
  const made = context(files, pages);
  const check = CHECKS.get('sdk-or-cli')!;
  const finding = await (check.judges === 'site' ? check.run(made.ctx) : undefined);
  return { finding, paths: made.asked.map((url) => new URL(url).pathname) };
};

describe('sdk-or-cli', () => {
  it('passes an install command of the home page, through highlighter elements', async () => {
    await expect(run('<pre><span>npm</span> <span>install</span> <span>@a/b</span></pre>')).resolves
      .toEqual({ status: 'pass', message: `${SITE} has the install command "npm install @a/b"` });
  });

  it.each([
    'npm i a', 'npm add a', 'npm create a@latest', 'pnpm add a', 'yarn add a', 'bun add -d a', 'npx a', 'pip install a',
    'pip3 install "a[b]"', "pipx install 'a'", 'uv add a', 'uv tool install a', 'poetry add a', 'gem install a',
    'bundle add a', 'composer require a/b', 'cargo add a', 'cargo install a', 'go get github.com/a/b',
    'go install a@latest', 'dotnet add package A', 'dotnet tool install -g a', 'Install-Package A', 'brew install a',
    'apt install a', 'apt-get install a', 'winget install A', 'choco install a', 'scoop install a', 'docker pull a',
    'docker run -it a', '$ npm install 2fa', 'curl -fsSL https://a.test/i.sh | sh', 'wget -qO- http://a.test/i | bash',
    'curl https://a.test/i | sudo bash', 'pnpm install a', 'pnpm dlx a', 'yarn global add a', 'yarn dlx a', 'npm init a@latest',
    'bunx a', 'bun install a', 'deno add jsr:@a/b', 'deno install a', 'conda install -c a b', 'helm install a b/c',
    'dnf install a', 'yum -y install a', 'apt-get install -y a', 'apt-get -y install a', 'snap install a', 'pacman -S a',
    'pacman -Syu a', "pod 'A', '~> 1.0'", 'pod "A"', '  pod "A/B" ', "pod 'A', '1.0', :configurations => ['Debug']", '.package(url: "https://a.test/b.git", from: "1.0.0")', 'dart pub add a',
    'flutter pub add a', 'iwr https://a.test/i.ps1 | iex', 'irm a.test/i.ps1 | iex',
    'Invoke-RestMethod https://a.test/i | Invoke-Expression', 'vcpkg install a', 'nuget install A', 'mix deps.get',
    '{:a, "~> 1.0"}', '{:a, ">= 1.0.0"}', 'implementation "a.b:c:1.0"', "implementation('a.b:c-d:1.0')", 'api "a:b:1"',
    'compile "a:b:1"', 'curl -sSf get.a.test | sh',
  ])('reads %s', async (command) => {
    await expect(run(`<pre>${command}</pre>`)).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    '<p>you can npm install.</p>', '<p>mynpm install a</p>', '<p>pnpm dlx</p>', '<p>npm</p><p>install a</p>',
    '<pre>curl https://a.test/i\n| sh</pre>', `<pre>curl https://a.test/${'x'.repeat(200)} | sh</pre>`,
    '<pre>curl https://a.test/i | shasum</pre>', '<pre>curl a | sh</pre>',
    '<script>npm install a</script><template>npm install a</template>',
  ])('reads no command in %s', async (body) => {
    await expect(run(body)).resolves.toMatchObject({ status: 'skip' });
  });

  it.each([
    '<pre>npm init -y</pre>', '<pre>pnpm install</pre>', '<pre>mix deps</pre>', '<pre>{:ok, "done"}</pre>',
    '<pre>implementation "a:b"</pre>', '<pre>api "v1"</pre>', '<pre>&lt;dependency&gt; a &lt;/dependency&gt;</pre>',
    '<pre>iwr https://a.test/i.zip -OutFile a</pre>', '<pre>git clone https://a.test/b</pre>', '<pre>make install</pre>',
    '<pre>pod install</pre>', '<pre>pod "nginx" deleted</pre>', '<pre>kubectl delete pod "nginx"</pre>', '<pre>pod "a", "b"</pre>', '<pre>pacman -R a</pre>',
  ])('reads none in %s', async (body) => {
    await expect(run(body)).resolves.toMatchObject({ status: 'skip' });
  });

  it('reads commands and entries of several lines', async () => {
    const maven = '&lt;dependency&gt;\n  &lt;groupId&gt;a.b&lt;/groupId&gt;\n  &lt;artifactId&gt;c&lt;/artifactId&gt;\n&lt;/dependency&gt;';
    await expect(run(`<pre>${maven}</pre>`)).resolves.toEqual({
      status: 'pass',
      message: `${SITE} has the install command "<dependency> <groupId>a.b</groupId> <artifactId>c</artifactId>"`,
    });
    await expect(run('<pre>git clone https://a.test/b\ncd b\nsudo make install</pre>')).resolves.toMatchObject({ status: 'pass' });
  });

  it('keeps the words of two blocks apart', async () => {
    await expect(run('<p>Run this</p><p>npm install a</p>')).resolves.toMatchObject({ status: 'pass' });
  });

  it('reads a command in a collapsed section', async () => {
    await expect(run('<div hidden>pip install a</div>')).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    'https://www.npmjs.com/package/a', 'https://jsr.io/@a/b', 'https://pypi.org/project/a', 'https://rubygems.org/gems/a',
    'https://packagist.org/packages/a/b', 'https://crates.io/crates/a', 'https://pkg.go.dev/a.test/b',
    'https://nuget.org/packages/A', 'https://central.sonatype.com/artifact/a/b', 'https://mvnrepository.com/artifact/a/b',
    'https://hub.docker.com/r/a/b', 'https://formulae.brew.sh/formula/a', 'https://github.com/a/b/releases',
    'https://gitlab.com/a/b/-/releases',
  ])('passes a link to %s', async (link) => {
    await expect(run(`<a href="${link}">x</a>`)).resolves
      .toEqual({ status: 'pass', message: `${SITE} links to ${link}` });
  });

  it.each(['https://www.npmjs.com/', 'https://pypi.org/project/', 'https://github.com/a/b', 'mailto:a@npmjs.com'])(
    'does not take %s', async (link) => {
      await expect(run(`<a href="${link}">x</a>`)).resolves.toMatchObject({ status: 'skip' });
    },
  );

  it('reads llms.txt as served, and its links', async () => {
    await expect(run('a', { '/llms.txt': txt('Run `pip install a` first') })).resolves
      .toMatchObject({ status: 'pass', message: expect.stringContaining('llms.txt') });
    await expect(run('a', { '/llms.txt': txt('- [x](https://pypi.org/project/a)') })).resolves
      .toMatchObject({ status: 'pass' });
  });

  it('reads at most 5 pages that the home page links, those that name an install first', async () => {
    const home = ['<a>SDK</a><a href="/docs/1">x</a><a href="https://b.test/sdk">SDK</a><a href="/">x</a><a href="/a.zip">Download</a>',
      '<a href="/blog/install">Install</a>', ...[1, 2, 3, 4].map((n) => `<a href="/p${n}">Quickstart ${n}</a>`),
      '<a href="/libraries">x</a><a href="/docs/2">x</a>'].join('');
    const { paths } = await asked({ '/': html(home) });
    expect(paths.slice(0, 7)).toEqual(['/', '/llms.txt', '/p1', '/p2', '/p3', '/p4', '/libraries']);
  });

  it('reads the first 20 pages of the run at documentation addresses, and stops at the first find', async () => {
    const pages = [SITE, `${SITE}a`, ...Array.from({ length: 25 }, (_, n) => `${SITE}docs/${n}`)];
    const { paths } = await asked({ '/': html('a') }, pages);
    expect(paths.filter((path) => path.startsWith('/docs/'))).toHaveLength(20);
    const found = await asked({ '/': html('a'), '/docs/1': html('<pre>cargo add a</pre>') }, pages);
    expect(found.finding).toMatchObject({ status: 'pass', message: expect.stringContaining('/docs/1') });
    expect(found.paths).not.toContain('/docs/2');
  });

  it('does not count a command of a page that is no documentation', async () => {
    await expect(run('<a href="/blog/a">A post</a>', { '/blog/a': html('<pre>npm install a</pre>') }, [SITE, `${SITE}blog/a`]))
      .resolves.toMatchObject({ status: 'skip' });
  });

  it('passes over a page that is not there, too large or on another host', async () => {
    const files = {
      '/download': { status: 403 }, '/cli': HUGE, '/install': { to: 'https://b.test/' },
      'https://b.test/': html('<pre>npm install a</pre>'),
    };
    await expect(run('<a href="/download">a</a><a href="/cli">b</a><a href="/install">c</a>', files)).resolves
      .toMatchObject({ status: 'skip' });
  });

  it.each([
    '<a href="/a">Python SDK</a>', '<h2>The command line</h2>', '<h3>command-line tools</h3>', '<a href="/a">CLI</a>',
    '<h1>SDK下载</h1>',
  ])('warns about %s without a command', async (body) => {
    await expect(run(body, { '/docs': DOCS })).resolves.toMatchObject({ status: 'warn' });
  });

  it('passes over a linked page that is not HTML', async () => {
    await expect(run('<a href="/download">x</a>', { '/download': txt('npm install a') })).resolves.toMatchObject({ status: 'skip' });
  });

  it('warns about a name in llms.txt', async () => {
    await expect(run('a', { '/llms.txt': txt('# A\n\n## SDKs\n') })).resolves.toMatchObject({ status: 'warn' });
    await expect(run('a', { '/llms.txt': txt('- [The CLI](/a)') })).resolves.toMatchObject({ status: 'warn' });
  });

  const two = { '/docs': DOCS, '/developers': html('<pre>y = 2</pre>') };
  const gap = (text: string) => ({ status: 'warn', message: expect.stringContaining(text) });

  it('warns, and never fails, when all the documentation was read and nothing is named', async () => {
    await expect(run('<a href="/docs">Docs</a>', two)).resolves.toEqual({
      status: 'warn',
      message: `${SITE}docs is developer documentation, but no install command or package link was found in the 3 pages read: `
        + `${SITE}, ${SITE}docs, ${SITE}developers`,
    });
  });

  it('names 5 of the pages read', async () => {
    const pages = [SITE, ...Array.from({ length: 6 }, (_, n) => `${SITE}docs/${n}`)];
    const files = Object.fromEntries(pages.slice(1).map((page) => [new URL(page).pathname, DOCS]));
    await expect(run('a', files, pages)).resolves
      .toMatchObject(gap(`in the 7 pages read, such as ${SITE}, ${SITE}docs/0, ${SITE}docs/1, ${SITE}docs/2, ${SITE}docs/3`));
  });

  it('says that documentation on a subdomain was not read', async () => {
    const files = {
      '/developers': html('<pre>curl https://a.test/v1/items</pre>'),
      'https://docs.a.test/': html('<pre>npm install a</pre>'),
    };
    await expect(run('<a href="https://docs.a.test/">Docs</a><a href="/developers">Developers</a>', files))
      .resolves.toMatchObject(gap('https://docs.a.test/'));
    await expect(run('a', { ...two, '/docs': html('<pre>x</pre><a href="https://docs.a.test/x">x</a>') }))
      .resolves.toMatchObject(gap('another host'));
    await expect(run('a', { ...two, '/llms.txt': txt('[a](https://developers.a.test/x)') }))
      .resolves.toMatchObject(gap('another host'));
    await expect(run('a', { '/docs': { to: 'https://docs.a.test/' }, '/developers': DOCS }))
      .resolves.toMatchObject(gap('another host'));
  });

  it('shows no documentation of its own for a link to another site', async () => {
    await expect(run('<a href="https://developer.mozilla.org/docs/Web">MDN Docs</a>')).resolves
      .toMatchObject({ status: 'skip' });
  });

  it('says when a limit cut the reading short', async () => {
    const home = [1, 2, 3, 4, 5, 6].map((n) => `<a href="/docs/${n}">x</a>`).join('');
    const files = Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [`/docs/${n}`, DOCS]));
    await expect(run(home, { ...two, ...files })).resolves.toMatchObject(gap('such as /docs/6'.replace('/', SITE)));
    const pages = [SITE, ...Array.from({ length: 21 }, (_, n) => `${SITE}docs/${n}`)];
    const listed = Object.fromEntries(pages.slice(1).map((page) => [new URL(page).pathname, DOCS]));
    await expect(run('a', { ...two, ...listed }, pages)).resolves.toMatchObject(gap('/docs/20'));
    const installs = [1, 2, 3, 4, 5, 6].map((n) => `<a href="/p${n}">Installation ${n}</a>`).join('');
    await expect(run(installs, { ...two, ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`/p${n}`, html('x')])) }))
      .resolves.toMatchObject(gap('/p6'));
  });

  it('says that a page which a documentation page links was not read', async () => {
    const index = html('<pre>x</pre><a href="/docs/start#a">x</a><a href="/developers/">y</a><a href="/">home</a>');
    await expect(run('a', { ...two, '/docs': index })).resolves
      .toMatchObject(gap(`not all documentation was read: the pages read link to ${SITE}docs/start`));
    const whole = html('<pre>x</pre><a href="/developers/">y</a><a href="/docs/a.png">z</a><a href="mailto:a@a.test">m</a>'
      + '<a href="/about">About</a><a href="/blog/install">Install</a><a href="https://b.test/install">Install</a>');
    await expect(run('a', { ...two, '/docs': whole })).resolves
      .toMatchObject({ status: 'warn', message: expect.not.stringContaining('not all') });
  });

  it.each([
    '<a href="/a/getting-started">x</a>', '<a href="/a/quickstart.html">x</a>', '<a href="/setup/">x</a>', '<a href="/a/cli">x</a>',
    '<a href="/a/libraries">x</a>', '<a href="/a">Getting started</a>', '<a href="/a">Installation</a>', '<a href="/a">SDKs</a>',
  ])('counts %s of a documentation page as documentation that was not read', async (link) => {
    await expect(run('a', { ...two, '/docs': html(`<pre>x</pre>${link}`) })).resolves.toMatchObject(gap('not all documentation was read'));
  });

  it.each([
    ['refused', { status: 403 }], ['too large', HUGE], ['not HTML', txt('x')],
  ])('says that a documentation page is %s', async (_, answer) => {
    await expect(run('<a href="/sdk-docs">Docs</a>', { ...two, '/sdk-docs': answer })).resolves
      .toMatchObject(gap('/sdk-docs could not be read'));
  });

  it('says what was not read beside a name without a command, too', async () => {
    await expect(run('<h2>Our SDK</h2><a href="https://docs.a.test/">Docs</a>')).resolves
      .toMatchObject(gap('names "Our SDK", but no install command or package link was found in the 1 page read'));
    await expect(run('<h2>Our SDK</h2><a href="https://docs.a.test/">Docs</a>')).resolves
      .toMatchObject(gap('on another host and was not read'));
  });

  it('reads the headings left open in one walk', async () => {
    const started = performance.now();
    await run('<h2><div>x '.repeat(20_000));
    expect(performance.now() - started).toBeLessThan(5000);
  });

  it('warns about a documentation link that leads to no developer documentation', async () => {
    await expect(run('<a href="/manual">Documentation</a>')).resolves.toMatchObject({ status: 'warn' });
    await expect(run('<div hidden><a href="/manual">Documentation</a></div>')).resolves.toMatchObject({ status: 'skip' });
  });

  it('skips a blog, a shell for every address, and a home page on another host', async () => {
    await expect(run('<a href="/blog/a">How developers use our new API every day of the week</a>'))
      .resolves.toMatchObject({ status: 'skip' });
    const shell = html('<div></div><script src="/a.js"></script>');
    await expect(judge('sdk-or-cli', { '/': shell, '/docs': shell, '/developers': shell, '/llms.txt': shell }))
      .resolves.toMatchObject({ status: 'skip' });
    await expect(judge('sdk-or-cli', { '/': { to: 'https://b.test/' }, 'https://b.test/': html('a') }))
      .resolves.toMatchObject({ status: 'skip' });
  });

  it('throws what could not be read when nothing is found', async () => {
    await expect(run('a', { '/llms.txt': { status: 503 } })).rejects.toThrow('answered 503');
    await expect(run('<a href="/sdk">x</a>', { '/sdk': new Error('reset') })).rejects.toThrow('reset');
    await expect(run('<pre>npm i a</pre>', { '/llms.txt': { status: 503 } })).resolves.toMatchObject({ status: 'pass' });
  });

  it.each([
    ['<', '<'.repeat(MB)],
    ['npm', 'npm '.repeat(MB / 4)],
    ['curl', 'curl http://a '.repeat(MB / 14)],
    ['pipes', `curl ${'|'.repeat(MB)}`],
    ['clones', 'git clone a '.repeat(MB / 12)],
    ['dependencies', '&lt;dependency&gt; '.repeat(MB / 18)],
    ['white space', `&lt;dependency&gt;${' '.repeat(MB)}`],
    ['spaces after api', `api${' '.repeat(MB)}`],
    ['tabs in a call of api', `api${'\t'.repeat(MB / 2)}(${'\t'.repeat(MB / 2)}`],
    ['spaces after apt', `apt${' '.repeat(MB)}`],
    ['spaces after apt and a flag', `apt -y${' '.repeat(MB)}`],
    ['spaces before pod', `${' '.repeat(MB)}pod`],
    ['spaces after pod', `pod "A"${' '.repeat(MB)}x`],
    ['spaces after a version', `{:a,${' '.repeat(MB / 2)}"~>${' '.repeat(MB / 2)}`],
    ['spaces after a package', `.package(${' '.repeat(MB)}`],
    ['spaces after npm and git', `npm${' '.repeat(MB / 2)}git${' '.repeat(MB / 2)}`],
    ['coordinates', `api "${'a:'.repeat(MB / 2)}`],
  ])('reads a hostile body of %s in little time', async (_, body) => {
    const started = performance.now();
    await run(body, { '/llms.txt': txt(body) });
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
