import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cli, liveIo, type CliIo } from '../src/cli.ts';
import type { RunEnv } from '../src/run.ts';
import { available, stub, stubEnv, stubs, tracked } from './stubs.ts';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

async function invoke(argv: string[], over: Partial<RunEnv> = {}) {
  let out = '';
  let err = '';
  const written: string[] = [];
  const contents = new Map<string, string>();
  const io: CliIo = {
    stdout: (text) => { out += text; },
    stderr: (text) => { err += text; },
    runEnv: (log) => stubEnv({ writeFile: async (path, data) => { written.push(path); contents.set(path, data); }, ...over }, log),
  };
  return { code: await cli(argv, io), out, err, written, contents };
}

describe('the CLI', () => {
  it('prints the package version', async () => {
    expect(await invoke(['--version'])).toMatchObject({ code: 0, out: `${pkg.version}\n`, err: '' });
  });

  it('prints usage for --help', async () => {
    const result = await invoke(['--help']);
    expect(result).toMatchObject({ code: 0, err: '' });
    expect(result.out).toContain('agentic-rollcall scan <url...>');
    expect(result.out).toContain('--accept-file <path>');
    expect(result.out).toContain('do not print the summary');
    for (const text of ['--config <path>', '--profile <a,b>', 'afdocs, rollcall']) {
      expect(result.out).toContain(text);
    }
  });

  it.each<[string, string[], string]>([
    ['an unknown flag', ['scan', 'https://a.test/', '--nope'], "Unknown option '--nope'"],
    ['no command', [], 'give a command'],
    ['an unknown command', ['crawl'], "unknown command 'crawl'"],
    ['scan with no URL', ['scan'], 'give at least one URL'],
    ['a flag with no value', ['scan', 'https://a.test/', '--scanners'], '--scanners'],
    ['a bad value', ['scan', 'https://a.test/', '--fail-on', 'warn'], 'fail-on must be none or fail'],
    ['a bad profile', ['scan', 'https://a.test/', '--scanners', 'rollcall', '--profile', 'shop'],
      "unknown profile 'shop'"],
    ['a profile without rollcall', ['scan', 'https://a.test/', '--profile', 'docs'],
      'profile: needs scanners to include rollcall'],
  ])('exits 2 with usage on stderr for %s', async (_, argv, message) => {
    const result = await invoke(argv);
    expect(result).toMatchObject({ code: 2, out: '', written: [] });
    expect(result.err).toContain(message);
    expect(result.err).toContain('Usage:');
  });

  it('says in the usage that an add-on calls its own service', async () => {
    expect((await invoke(['--help'])).out.replace(/\s+/g, ' '))
      .toMatch(/ An add-on that the config file names calls its own service\. $/);
  });

  it('stops at a key in the config file, before any request, and does not show it', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'cli-addons-'));
    try {
      const config = join(folder, 'rollcall.yml');
      writeFileSync(config, 'site: https://a.test\naddons: { ahrefs: { project: 1234567, api-key: test-key-0000 } }\n');
      const runEnv = () => { throw new Error('the run started'); };
      let err = '';
      const code = await cli(['scan', '--scanners', 'rollcall', '--config', config], {
        stdout: () => {}, stderr: (text) => { err += text; }, runEnv,
      });
      expect(code).toBe(2);
      expect(err).toContain("'addons.ahrefs' has a member that is not known; the known ones are: project");
      expect(err).not.toContain('test-key');
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it('scans, prints the top of the scorecard and where the files are', async () => {
    const result = await invoke(['scan', 'https://a.test/', 'https://a.test/b', '--output-dir', 'out']);
    expect(result.code).toBe(0);
    expect(result.out).toMatch(/^## No rule fails on https:\/\/a\.test\/\n/);
    expect(result.out).not.toContain('<details>');
    expect(result.out.endsWith(`\n\nFiles: out\nFix prompts: ${join('out', 'fix-prompts.md')}\n`)).toBe(true);
    expect(result.err).toContain('isitagentready: sending 2 URLs to isitagentready.com\n');
    expect(result.written).toHaveLength(6);
    expect(result.written[0]).toMatch(/^out/);
  });

  it('prints the paths as they are, without the escapes of markdown', async () => {
    const { out } = await invoke(['scan', 'https://example.com', '--output-dir', 'a [b] & c']);
    expect(out).toContain(`\nFiles: a [b] & c\nFix prompts: ${join('a [b] & c', 'fix-prompts.md')}\n`);
  });

  it('runs the own scanner from the site of its config file, with no URL', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'rollcall-'));
    // no sitemap: the stub answers every request with an empty body
    const config = join(folder, 'rollcall.yml');
    writeFileSync(config, 'site: https://a.test\npages: { list: [/, /pricing] }\n');
    try {
      const result = await invoke(['scan', '--scanners', 'rollcall', '--config', config, '--profile', 'docs']);

      expect(result).toMatchObject({ code: 0 });
      expect(result.err).toContain(
        'rollcall: checking https://a.test/ from this machine; no URL is sent to a scanning service\n',
      );
      expect(result.err).not.toContain('scan failed');
      expect(result.out).toContain('Profiles: docs');
      expect(result.out).toContain('2 pages; local');
      expect(result.written).toHaveLength(6);
    } finally {
      rmSync(folder, { recursive: true });
    }
  });

  it('passes the other flags on, and --quiet prints no summary', async () => {
    let seen: unknown;
    const adapters = stubs({
      afdocs: stub('afdocs', async (input) => {
        seen = input;
        return available('afdocs', 'fail');
      }),
    });
    const result = await invoke(
      ['scan', 'http://localhost:1/', '--scanners', 'afdocs', '--fail-on', 'fail',
        '--afdocs-config', 'examples/afdocs-config.yml', '--quiet'],
      { adapters },
    );
    expect(result).toMatchObject({
      code: 1,
      out: '',
      err: 'agentic-rollcall: 1 rule fails, and fail-on is fail. See "Fix first" in the scorecard: agentic-rollcall/scorecard.md\n',
    });
    expect(seen).toEqual({ urls: ['http://localhost:1/'], own: null, afdocsConfig: {
      url: 'https://example.com', pages: expect.any(Array), options: { requestDelay: 500 },
    } });
  });

  it.each([
    ['is missing', 'test/no-such.yml', 'cannot read test/no-such.yml: no such file'],
    ['is not YAML', 'README.md', 'README.md is not valid YAML'],
    ['has the wrong shape', '.nvmrc', '.nvmrc is not a mapping with an accept list'],
  ])('exits 2 before any scan when the accept file %s', async (_name, path, message) => {
    const { adapters, called } = tracked();
    const result = await invoke(['scan', 'https://a.test/', '--accept-file', path], { adapters });

    expect(result).toMatchObject({ code: 2, out: '', written: [] });
    expect(result.err).toContain(`agentic-rollcall: accept-file: ${message}`);
    expect(called).toEqual([]);
  });

  it.each([
    ['is missing', 'test/no-such.yml', 'cannot read test/no-such.yml: no such file'],
    ['is not YAML', 'README.md', 'README.md is not valid YAML'],
    ['has the wrong shape', '.nvmrc', '.nvmrc is not a mapping'],
  ])('exits 2 before any scan when the afdocs config %s', async (_name, path, message) => {
    const { adapters, called } = tracked();
    const result = await invoke(['scan', 'https://a.test/', '--afdocs-config', path], { adapters });

    expect(result).toMatchObject({ code: 2, out: '', written: [] });
    expect(result.err).toContain(`agentic-rollcall: afdocs-config: ${message}`);
    expect(called).toEqual([]);
  });

  it.each<unknown>([new Error('disk\nfull'), 'disk\nfull'])(
    'prints an unexpected error on one line without a stack (%s)',
    async (thrown) => {
      const result = await invoke(
        ['scan', 'https://a.test/', '--scanners', 'afdocs'],
        { writeFile: async () => { throw thrown; } },
      );
      expect(result).toMatchObject({ code: 1, out: '', err: 'agentic-rollcall: disk full\n' });
    },
  );
});

describe('the CLI in a workflow step', () => {
  const COMMAND = '##[set-output name=x;]y';

  it('breaks the ##[ command form in log lines and errors', async () => {
    const adapters = stubs({
      isagentready: stub('isagentready', async () => { throw new Error(`no ${COMMAND}`); }),
    });
    const logged = await invoke(['scan', 'https://a.test/', '--quiet'], { adapters });
    const usage = await invoke(['scan', 'https://a.test/', '--scanners', COMMAND]);
    const failed = await invoke(
      ['scan', 'https://a.test/', '--quiet'],
      { writeFile: async () => { throw new Error(COMMAND); } },
    );

    expect(logged.err).toContain('isagentready: scan failed: no ## [set-output name=x;]y\n');
    expect(usage).toMatchObject({ code: 2 });
    expect(usage.err).toContain("unknown scanner '## [set-output name=x;]y'");
    expect(failed).toMatchObject({ code: 1, err: expect.stringContaining('agentic-rollcall: ## [set-output') });
    for (const { out, err } of [logged, usage, failed]) expect(out + err).not.toContain('##[');
  });

  it('prints and writes no such command, wherever a scanner or a URL puts one', async () => {
    const link = `https://b.test/${COMMAND}`;
    const urls = [`https://a.test/${COMMAND}`];
    const adapters = stubs({
      isagentready: stub('isagentready', async () => ({
        scanner: 'isagentready', available: false, reason: COMMAND,
      })),
      afdocs: stub('afdocs', async () => {
        const run = available('afdocs', 'fail');
        if (!run.available) return run;
        const [first] = run.checks;
        const hostile = { ...first!, message: COMMAND, link, pages: [{ url: link, status: 'fail' as const }] };
        return {
          ...run,
          headline: { kind: 'score', score: 1, grade: COMMAND },
          checks: [hostile, { ...hostile, checkId: COMMAND }],
        };
      }),
    });
    adapters.afdocs.detail = () => [];
    const { out, contents } = await invoke(['scan', ...urls, '--output-dir', COMMAND], { adapters });
    const scorecard = contents.get(join(COMMAND, 'scorecard.md'))!;

    expect(out).toContain('unavailable: ##\\[set-output name=x;\\]y');
    expect(out).toContain('\nFiles: ## [set-output name=x;]y\n');
    expect(out).toContain(`\nFix prompts: ${join('## [set-output name=x;]y', 'fix-prompts.md')}\n`);
    expect(scorecard).toContain('](https://b.test/##%5Bset-output%20name=x;]y)');
    expect(out + scorecard).not.toContain('##[');
  });
});

describe('liveIo', () => {
  it('writes to the streams it is given', () => {
    let out = '';
    let err = '';
    const real = liveIo({
      stdout: { write: (text: string) => { out += text; return true; } },
      stderr: { write: (text: string) => { err += text; return true; } },
    });
    real.stdout('a');
    real.stderr('b');
    expect([out, err]).toEqual(['a', 'b']);
    expect(real.runEnv(() => {}).tool.name).toBe('agentic-rollcall');
  });
});
