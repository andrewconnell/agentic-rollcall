import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalog } from '../src/catalog.ts';
import { TOOL as CLI_TOOL } from '../src/cli.ts';
import { liveIo, main, TOOL, type MainIo } from '../src/main.ts';
import { available, stub, stubEnv, stubs, tracked } from './stubs.ts';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

let folder: string;
let out: string;
let err: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), 'rollcall-'));
  out = '';
  err = '';
});

afterEach(async () => {
  await rm(folder, { recursive: true });
});

function env(over: Record<string, string> = {}): Record<string, string> {
  return {
    INPUT_URLS: 'https://a.test/',
    'INPUT_FAIL-ON': 'none',
    'INPUT_OUTPUT-DIR': 'out',
    GITHUB_OUTPUT: join(folder, 'outputs'),
    GITHUB_STEP_SUMMARY: join(folder, 'summary'),
    ...over,
  };
}

function io(over: Partial<MainIo> = {}): MainIo {
  const real = liveIo({
    env: env(),
    stdout: { write: (text: string) => { out += text; return true; } },
    stderr: { write: (text: string) => { err += text; return true; } },
  });
  return { ...real, runEnv: (log) => stubEnv({}, log), ...over };
}

// name -> value, from the delimiter form
async function outputs(): Promise<Record<string, string>> {
  const content = await readFile(join(folder, 'outputs'), 'utf8');
  return Object.fromEntries(
    [...content.matchAll(/^(.+?)<<(.+)\n([\s\S]*?)\n\2$/gm)].map((found) => [found[1], found[3]]),
  );
}

describe('the action', () => {
  it('names itself and reports the package version', () => {
    expect(TOOL).toEqual({ name: 'agentic-rollcall', version: pkg.version });
    expect(CLI_TOOL).toEqual(TOOL);
  });

  it('writes the outputs and appends the scorecard to the summary', async () => {
    await writeFile(join(folder, 'summary'), 'before\n');

    expect(await main(io())).toBe(0);

    expect(await outputs()).toEqual({
      'report-json': join('out', 'report.json'),
      scorecard: join('out', 'scorecard.md'),
      'report-html': join('out', 'report.html'),
      badge: join('out', 'badge.svg'),
      'failing-pages': join('out', 'failing-pages.md'),
      'fix-prompts': join('out', 'fix-prompts.md'),
      pass: expect.stringMatching(/^[1-9]\d*$/),
      warn: '0',
      fail: '0',
      skip: expect.stringMatching(/^\d+$/),
      applicable: expect.stringMatching(/^[1-9]\d*$/),
      accepted: '0',
      excluded: '',
      'not-checked': '',
      'isitagentready-level': '3',
      'isagentready-score': '72',
      'afdocs-score': '91',
    });
    expect(await readFile(join(folder, 'summary'), 'utf8')).toMatch(/^before\n## No rule fails on https:\/\/a\.test\/\n/);
    expect(out).toContain('isagentready: sending the first URL to isagentready.com');
    expect(err).toBe('');
  });

  it('puts no prompt in the job summary', async () => {
    const adapters = stubs({ afdocs: stub('afdocs', async () => available('afdocs', 'fail')) });

    await main(io({ runEnv: (log) => stubEnv({ adapters }, log) }));

    const summary = await readFile(join(folder, 'summary'), 'utf8');
    expect(summary).toMatch(/^## 1 rule fails/);
    expect(summary).not.toMatch(/agent readiness problem|fix-prompts/);
  });

  it('leaves the headline of an unavailable or unselected scanner empty', async () => {
    const adapters = stubs({
      isagentready: stub('isagentready', async () => ({ scanner: 'isagentready', available: false, reason: 'down' })),
      afdocs: stub('afdocs', async () => ({ ...available('afdocs'), headline: null })),
    });
    await main(io({
      env: env({ INPUT_SCANNERS: 'isagentready,afdocs' }),
      runEnv: (log) => stubEnv({ adapters }, log),
    }));

    expect(await outputs()).toMatchObject({
      'isitagentready-level': '', 'isagentready-score': '', 'afdocs-score': '',
    });
  });

  it('exits 1 on a failing rule with fail-on fail, and says why in one error line', async () => {
    const adapters = stubs({
      isagentready: stub('isagentready', async () => available('isagentready', 'fail')),
      afdocs: stub('afdocs', async () => available('afdocs', 'fail')),
    });
    const code = await main(io({
      env: env({ 'INPUT_FAIL-ON': 'fail', 'INPUT_OUTPUT-DIR': '##[x]' }),
      runEnv: (log) => stubEnv({ adapters }, log),
    }));
    expect(code).toBe(1);
    expect(err).toBe('::error::2 rules fail, and fail-on is fail. See "Fix first" in the scorecard: ## [x]/scorecard.md\n');
    expect(await outputs()).toMatchObject({ fail: '2' });
  });

  it('reads config and profile, and counts what the own scanner left out', async () => {
    const config = join(folder, 'rollcall.yml');
    await writeFile(config, 'site: https://a.test\nexclude:\n  - rule: robots-txt\n    reason: None.\n');

    expect(await main(io({
      env: env({
        INPUT_URLS: '', INPUT_SCANNERS: 'rollcall', INPUT_CONFIG: config, INPUT_PROFILE: 'app',
      }),
    }))).toBe(0);

    const written = await outputs();
    expect(written.excluded).toBe('1');
    expect(written['not-checked']).toMatch(/^[1-9]\d*$/);
    expect(out).toContain('rollcall: checking https://a.test/ from this machine');
    expect(await readFile(join(folder, 'summary'), 'utf8')).toContain('Profiles: app');
  });

  it('writes how many rules the accept file accepted', async () => {
    const rule = loadCatalog().rules.find((found) => found.checks.afdocs)!.id;
    const accept = join(folder, 'accept.yml');
    await writeFile(accept, `accept:\n  - rule: ${rule}\n    reason: On purpose.\n`);
    const adapters = stubs({ afdocs: stub('afdocs', async () => available('afdocs', 'fail')) });

    expect(await main(io({
      env: env({ 'INPUT_FAIL-ON': 'fail', 'INPUT_ACCEPT-FILE': accept }),
      runEnv: (log) => stubEnv({ adapters }, log),
    }))).toBe(0);

    expect(await outputs()).toMatchObject({ accepted: '1', fail: '0' });
    expect(out).toContain(`accept-file: 1 rule accepted: ${rule}\n`);
    expect(err).toBe('');
  });

  it('writes no error line for a failing rule with fail-on none', async () => {
    const adapters = stubs({ afdocs: stub('afdocs', async () => available('afdocs', 'fail')) });
    expect(await main(io({ runEnv: (log) => stubEnv({ adapters }, log) }))).toBe(0);
    expect(err).toBe('');
  });

  it('shortens a scorecard too long for the job summary, and keeps the file whole', async () => {
    const rows = Array.from({ length: 1200 }, (_, index) => [`${index} ${'x'.repeat(900)}`]);
    const adapters = stubs({
      afdocs: {
        ...stub('afdocs'),
        detail: () => [{ kind: 'table', heading: 'Long', columns: ['Text'], rows }],
      },
    });
    const written = new Map<string, string>();
    await main(io({
      runEnv: (log) => stubEnv({
        adapters, writeFile: async (path, data) => { written.set(path, data); },
      }, log),
    }));
    const summary = await readFile(join(folder, 'summary'), 'utf8');

    expect(written.get(join('out', 'scorecard.md'))).toContain(`| ${rows.at(-1)![0]} |`);
    expect(summary).toMatch(/^## No rule fails on /);
    expect(summary).toContain(`The full scorecard is in the output file ${join('out', 'scorecard.md')}.`);
    expect(summary.length).toBeLessThan(5000);
  });

  const RUN = { GITHUB_SERVER_URL: 'https://ghe.test', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '7' };
  const NO_LINK = "Full report: `report.html`, in this run's artifacts if your workflow keeps it.";

  it.each([
    [RUN, "Full report: `report.html`, in [this run's artifacts](https://ghe.test/o/r/actions/runs/7#artifacts) if your workflow keeps it."],
    [{}, NO_LINK],
    [{ ...RUN, GITHUB_RUN_ID: '' }, NO_LINK],
  ])('says in the summary where the full report is (%o)', async (extra, line) => {
    const written = new Map<string, string>();
    await main(io({
      env: env(extra),
      runEnv: (log) => stubEnv({ writeFile: async (path, data) => { written.set(path, data); } }, log),
    }));
    const summary = await readFile(join(folder, 'summary'), 'utf8');

    expect(summary.split('\n')).toContain(line);
    // the file itself has its neighbour beside it
    expect(written.get(join('out', 'scorecard.md'))).toContain('Full report: [report.html](report.html)\n');
    expect(summary).not.toContain('(report.html)');
  });

  it('runs without the output and summary files', async () => {
    expect(await main(io({ env: { INPUT_URLS: 'https://a.test/' } }))).toBe(0);
    expect(err).toBe('');
  });

  it('picks a delimiter that the value does not hold', async () => {
    const offered = ['out', 'safe'];
    let next = 0;
    await main(io({ delimiter: () => offered[next++ % offered.length]! }));
    expect(await readFile(join(folder, 'outputs'), 'utf8'))
      .toContain(`report-json<<safe\n${join('out', 'report.json')}\nsafe\n`);
  });

  it('keeps each log line to one line, so none becomes a workflow command', async () => {
    const adapters = stubs({
      isagentready: stub('isagentready', async () => { throw new Error('no\r\n::warning::x'); }),
    });
    await main(io({ runEnv: (log) => stubEnv({ adapters }, log) }));
    expect(out).toContain('isagentready: scan failed: no ::warning::x\n');
  });

  it('breaks the ##[ command form, which the runner reads anywhere in a line', async () => {
    const adapters = stubs({
      isagentready: stub('isagentready', async () => {
        throw new Error('no ##[set-output name=pass;]999 ###[error]x');
      }),
    });
    await main(io({ runEnv: (log) => stubEnv({ adapters }, log) }));
    expect(out).toContain('isagentready: scan failed: no ## [set-output name=pass;]999 ### [error]x\n');
    expect(out).not.toContain('##[');
  });

  it('breaks it in an error line too', async () => {
    await main(io({ env: env({ INPUT_SCANNERS: '##[error]x' }) }));
    await main(io({
      runEnv: (log) => stubEnv({ writeFile: async () => { throw new Error('##[group]'); } }, log),
    }));
    expect(err).toContain("unknown scanner '## [error]x'");
    expect(err).toContain('::error::## [group]\n');
    expect(err).not.toContain('##[');
  });

  it.each<[string, Record<string, string>, string]>([
    ['no inputs', {}, '::error::urls: give at least one URL\n'],
    ['a bad input', { INPUT_URLS: 'https://a.test/', INPUT_SCANNERS: '100%' },
      "::error::scanners: unknown scanner '100%25'\n"],
  ])('reports %s as one error line and exits 1', async (_, vars, line) => {
    expect(await main(io({ env: vars }))).toBe(1);
    expect(err.startsWith(line.slice(0, -1))).toBe(true);
    expect(err.trimEnd().split('\n')).toHaveLength(1);
  });

  it.each([
    ['is missing', 'test/no-such.yml', 'cannot read test/no-such.yml: no such file'],
    ['is not YAML', 'README.md', 'README.md is not valid YAML'],
    ['has the wrong shape', '.nvmrc', '.nvmrc is not a mapping'],
  ])('exits 1 before any scan when the afdocs config %s', async (_name, path, message) => {
    const { adapters, called } = tracked();
    const code = await main(io({
      env: env({ 'INPUT_AFDOCS-CONFIG': path }),
      runEnv: (log) => stubEnv({ adapters }, log),
    }));

    expect(code).toBe(1);
    expect(err).toMatch(/^::error::.*\n$/);
    expect(err).toContain(`::error::afdocs-config: ${message}`);
    expect(out).toBe('');
    expect(called).toEqual([]);
  });

  it.each([
    ['is missing', 'test/no-such.yml', 'cannot read test/no-such.yml: no such file'],
    ['is not YAML', 'README.md', 'README.md is not valid YAML'],
    ['has the wrong shape', '.nvmrc', '.nvmrc is not a mapping with an accept list'],
  ])('exits 1 before any scan when the accept file %s', async (_name, path, message) => {
    const { adapters, called } = tracked();
    const code = await main(io({
      env: env({ 'INPUT_ACCEPT-FILE': path }),
      runEnv: (log) => stubEnv({ adapters }, log),
    }));

    expect(code).toBe(1);
    expect(err).toMatch(/^::error::.*\n$/);
    expect(err).toContain(`::error::accept-file: ${message}`);
    expect(out).toBe('');
    expect(called).toEqual([]);
  });

  it('gives a valid afdocs config to afdocs', async () => {
    const seen: unknown[] = [];
    const adapters = stubs({
      afdocs: stub('afdocs', async (input) => {
        seen.push(input.afdocsConfig);
        return available('afdocs');
      }),
    });
    await main(io({
      env: env({ 'INPUT_AFDOCS-CONFIG': 'examples/afdocs-config.yml' }),
      runEnv: (log) => stubEnv({ adapters }, log),
    }));

    expect(seen).toEqual([expect.objectContaining({ url: 'https://example.com' })]);
  });

  it.each<unknown>([new Error('disk\nfull'), 'disk\nfull'])(
    'reports an unexpected error on one line without a stack (%s)',
    async (thrown) => {
      const code = await main(io({
        runEnv: (log) => stubEnv({ writeFile: async () => { throw thrown; } }, log),
      }));
      expect(code).toBe(1);
      expect(err).toBe('::error::disk%0Afull\n');
    },
  );
});

describe('liveIo', () => {
  it('uses the process it is given', async () => {
    const real = liveIo({ env: { A: 'b' }, stdout: process.stdout, stderr: process.stderr });
    expect(real.env).toEqual({ A: 'b' });
    expect(real.delimiter()).toMatch(/^ghadelimiter_[0-9a-f-]{36}$/);
    expect(real.delimiter()).not.toBe(real.delimiter());
    expect(real.runEnv(() => {}).tool).toBe(TOOL);
  });
});
