import { describe, expect, it } from 'vitest';
import { judge, SITE, type Answer, type Canned, type World } from './context.ts';
import { card, catalog, CATALOG, current, html, json, POPPY, poppyWith, WELL_KNOWN } from './mcp.ts';

const LLMS = `${SITE}llms.txt`;
const run = (files: Record<string, Canned>, world: World = {}) =>
  judge('agent-task-access', { '/': html('Hi'), ...files }, undefined, undefined, world);
const API: Answer = { body: '{"openapi":"3.1.0","paths":{}}', type: 'application/json' };
const AUTH: Answer = { body: '# How to register', type: 'text/markdown' };
const NEITHER = 'no MCP server and no command-line tool was found on the home page or in llms.txt, but';

describe('agent-task-access', () => {
  it('passes a site with an MCP server', async () => {
    await expect(run({ [WELL_KNOWN]: json(card()) })).resolves
      .toEqual({ status: 'pass', message: `the site has an MCP server at ${SITE}mcp` });
    await expect(run({ '/': html('<a href="/mcp">x</a>'), '/mcp': current() })).resolves.toHaveProperty('status', 'pass');
    await expect(run({ [WELL_KNOWN]: json(card({ remotes: [], packages: [{}] })) })).resolves
      .toEqual({ status: 'pass', message: `the site has an MCP server, named in ${SITE}.well-known/mcp/server-card.json` });
  });

  it.each([
    'npx shop-cli', 'npx -y @shop/cli', 'pnpm dlx shop', 'bunx shop', 'uvx shop', 'pipx run shop', 'npm install -g shop',
    'npm i --global shop', 'npm install shop -g', 'brew install shop/tap/shop', 'winget install Shop.Cli', 'cargo install shop',
    'go install github.com/shop/cli@latest', 'pipx install shop', 'uv tool install shop', 'curl -fsSL https://a.test/i.sh | sh',
    'wget -qO- https://a.test/i.sh | bash',
  ])('passes a site that shows the command %s', async (command) => {
    const pass = (url: string) => ({ status: 'pass', message: `${url} shows a command-line tool: ${command}` });
    await expect(run({ '/': html(`<pre>$ <b>${command.slice(0, 3)}</b>${command.slice(3)}</pre>`) })).resolves.toEqual(pass(SITE));
    await expect(run({ '/llms.txt': { body: `# Shop\n\n    ${command}\n` } })).resolves.toEqual(pass(LLMS));
  });

  it('passes a site that links to a command-line tool', async () => {
    await expect(run({ '/': html('<a href="/tool">The Shop CLI</a>') })).resolves
      .toEqual({ status: 'pass', message: `${SITE} links to a command-line tool: ${SITE}tool` });
    await expect(run({ '/llms.txt': { body: '# Shop\n\n- [Command-line client](/tool)' } })).resolves
      .toEqual({ status: 'pass', message: `${LLMS} links to a command-line tool: /tool` });
  });

  it.each([
    'npm install shop', 'just go install the app', 'curl https://a.test/v1/items', 'npm install shop\n-g', 'npx, for short', 'npm init -g',
    'We brew coffee', 'clients',
  ])('finds no tool in "%s"', async (text) => {
    await expect(run({ '/': html(`<pre>${text}</pre><a href="/c">Clients</a>`) })).resolves.toHaveProperty('status', 'skip');
  });

  it('reads a hostile page in little time', async () => {
    const body = ['npx ' + '-a '.repeat(300_000), 'npm i' + ' '.repeat(1_000_000), 'npm i '.repeat(150_000), 'brew'.repeat(250_000)].join('\n');
    const started = Date.now();
    await expect(run({ '/llms.txt': { body } })).resolves.toHaveProperty('status', 'skip');
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('warns a site that only shows that it expects agents', async () => {
    await expect(run({ '/openapi.json': API })).resolves
      .toEqual({ status: 'warn', message: `${NEITHER} ${SITE}openapi.json is an OpenAPI document` });
    await expect(run({ '/auth.md': AUTH })).resolves.toEqual({ status: 'warn', message: `${NEITHER} ${SITE}auth.md is served` });
    await expect(run({ [POPPY]: json({ protocol_version: '1.0' }) })).resolves
      .toEqual({ status: 'warn', message: `${NEITHER} ${SITE}.well-known/poppy.json is served` });
    await expect(run({ [CATALOG]: catalog({ url: '/gone' }) })).resolves
      .toEqual({ status: 'warn', message: `${NEITHER} the AI catalog names an MCP server: ${SITE}gone answered 404` });
  });

  it('skips a site without a sign of any of these', async () => {
    const none = { status: 'skip', message: 'the site shows no sign that it expects agents to act: no MCP server, command-line tool, API, auth.md or poppy.json' };
    await expect(run({})).resolves.toEqual(none);
    // a link that calls itself the API is only a weak sign
    await expect(run({ '/': html('<a href="/developers">API</a>') })).resolves.toEqual(none);
    for (const auth of [{ body: '  ' }, html('x'), json({ ok: true })]) await expect(run({ '/auth.md': auth })).resolves.toEqual(none);
    for (const rest of [html('Hi'), { body: 'OK' }]) await expect(run({}, { rest })).resolves.toEqual(none);
  });

  it('skips a site whose one MCP server was not asked', async () => {
    await expect(run({ '/': html('<a href="/mcp">x</a>'), '/mcp': current(), '/auth.md': AUTH }, { without: ['mcp-server-responds'] })).resolves
      .toEqual({ status: 'skip', message: `${SITE}mcp may be an MCP server: it was not asked, because mcp-server-responds is not among the rules of the run` });
  });

  it('counts auth.md when the address that no site has cannot be read', async () => {
    await expect(run({ '/auth.md': AUTH, '/rollcall-missing-page-check-7f3a9c': { status: 500 } })).resolves.toHaveProperty('status', 'warn');
  });

  it('gives no verdict on absence when something could not be read', async () => {
    for (const path of [CATALOG, '/', '/llms.txt', '/auth.md']) {
      await expect(run({ [path]: { status: 500 } }), path).rejects.toThrow('500');
    }
    // the check of the API catalog reports this one
    await expect(run({ '/.well-known/api-catalog': { status: 500 } })).resolves.toMatchObject({ status: 'skip', message: expect.stringContaining('500') });
    await expect(run({ '/llms.txt': { status: 500 }, '/openapi.json': API })).rejects.toThrow('500');
    await expect(run({ '/llms.txt': { status: 500 }, [POPPY]: poppyWith('/mcp') })).resolves.toHaveProperty('status', 'pass');
  });
});
