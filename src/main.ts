// The action's entry point: inputs from INPUT_*, the scorecard to the job
// summary, outputs to GITHUB_OUTPUT.
import { randomUUID } from 'node:crypto';
import { appendFile } from 'node:fs/promises';
import { parseInputs } from './inputs.ts';
import { logLine, neutralise } from './neutralise.ts';
import { finish, liveEnv, run, type RunEnv, type RunResult } from './run.ts';
import type { ScannerId } from './types.ts';

export { TOOL } from './run.ts';

type Env = Record<string, string | undefined>;
interface Stream { write: (text: string) => unknown }

export interface MainIo {
  env: Env;
  runEnv: (log: (line: string) => void) => RunEnv;
  stdout: Stream;
  stderr: Stream;
  delimiter: () => string;
}

export function liveIo({ env, stdout, stderr }: Pick<MainIo, 'env' | 'stdout' | 'stderr'>): MainIo {
  return { env, stdout, stderr, runEnv: liveEnv, delimiter: () => `ghadelimiter_${randomUUID()}` };
}

// as the runner names it: upper case, hyphens kept
function input(env: Env, name: string): string {
  return env[`INPUT_${name.toUpperCase()}`] ?? '';
}

// The score or level a scanner reported, '' when it gave none.
function headline({ report }: RunResult, id: ScannerId): string {
  const found = report.scanners.find((entry) => entry.scanner === id)?.headline;
  if (!found) return '';
  return String(found.kind === 'level' ? found.level : found.score);
}

// The page of this workflow run, on GitHub or on an Enterprise Server.
function runUrlOf({ GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID }: Env): string | null {
  if (!GITHUB_SERVER_URL || !GITHUB_REPOSITORY || !GITHUB_RUN_ID) return null;
  return `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
}

function outputs(result: RunResult, delimiter: MainIo['delimiter']): string {
  const lines: string[] = [];
  // the delimiter form carries any value, newlines and all
  const output = (name: string, value: string): void => {
    let mark = delimiter();
    while (value.includes(mark)) mark = delimiter();
    lines.push(`${name}<<${mark}\n${value}\n${mark}\n`);
  };
  const { files, report: { tally, own } } = result;
  output('report-json', files.json);
  output('scorecard', files.scorecard);
  output('report-html', files.html);
  output('badge', files.badge);
  output('failing-pages', files.failingPages);
  output('fix-prompts', files.fixPrompts);
  output('pass', String(tally.pass));
  output('warn', String(tally.warn));
  output('fail', String(tally.fail));
  output('skip', String(tally.skip));
  output('applicable', String(tally.applicable));
  output('accepted', String(tally.accepted ?? 0));
  output('excluded', String(own?.excluded.length ?? ''));
  output('not-checked', String(own?.notChecked.length ?? ''));
  output('isitagentready-level', headline(result, 'isitagentready'));
  output('isagentready-score', headline(result, 'isagentready'));
  output('afdocs-score', headline(result, 'afdocs'));
  return lines.join('');
}

// An error as one workflow command, with the runner's escapes.
function errorCommand(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return `::error::${neutralise(message).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}\n`;
}

export async function main({ env, runEnv, stdout, stderr, delimiter }: MainIo): Promise<0 | 1> {
  const log = (line: string): void => {
    stdout.write(`${logLine(line)}\n`);
  };
  try {
    const options = parseInputs({
      urls: input(env, 'urls'),
      scanners: input(env, 'scanners'),
      failOn: input(env, 'fail-on'),
      outputDir: input(env, 'output-dir'),
      afdocsConfig: input(env, 'afdocs-config'),
      acceptFile: input(env, 'accept-file'),
      config: input(env, 'config'),
      profile: input(env, 'profile'),
    }, log);
    const result = await run(options, { ...runEnv(log), runUrl: runUrlOf(env) });
    if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, result.summary);
    if (env.GITHUB_OUTPUT) await appendFile(env.GITHUB_OUTPUT, outputs(result, delimiter));
    if (result.failure !== null) stderr.write(errorCommand(result.failure));
    return result.exitCode;
  } catch (error) {
    stderr.write(errorCommand(error));
    return 1;
  }
}

/* v8 ignore next -- runs only as the program, never when imported */
if (import.meta.main) finish(await main(liveIo(process)));
