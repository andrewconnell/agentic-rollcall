// The command line: `agentic-rollcall scan <url...>`.
import { parseArgs } from 'node:util';
import { parseInputs, type Options } from './inputs.ts';
import { logLine } from './neutralise.ts';
import { finish, liveEnv, run, TOOL, type RunEnv } from './run.ts';

export { TOOL } from './run.ts';

const USAGE = `Usage:
  agentic-rollcall scan <url...> [options]
  agentic-rollcall --version
  agentic-rollcall --help

Options:
  --scanners <a,b>         scanners to run: isitagentready, isagentready, afdocs, rollcall
  --fail-on <none|fail>    exit 1 on an unaccepted failure (default: none)
  --output-dir <dir>       folder for the report files (default: agentic-rollcall)
  --afdocs-config <path>   afdocs config file, with pages and options
  --accept-file <path>     YAML file of rules that fail on purpose
  --config <path>          config file of rollcall; alone, with a site in it,
                           rollcall needs no URL
  --profile <a,b>          kinds of site for rollcall: content, docs, ecommerce,
                           app, all
  --quiet                  do not print the summary

A scan sends the URLs to the hosted scanners it runs. rollcall, this
project's own scanner, sends no URL to a scanning service. An add-on that
the config file names calls its own service.
`;

export interface CliIo {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  runEnv: (log: (line: string) => void) => RunEnv;
}

interface Stream { write: (text: string) => unknown }

export function liveIo({ stdout, stderr }: { stdout: Stream; stderr: Stream }): CliIo {
  return {
    stdout: (text) => void stdout.write(text),
    stderr: (text) => void stderr.write(text),
    runEnv: liveEnv,
  };
}

type Command =
  | { kind: 'help' }
  | { kind: 'version' }
  | { kind: 'scan'; options: Options; quiet: boolean };

// Throws on anything wrong with the command line.
function parseCommand(argv: string[], log: (line: string) => void): Command {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      scanners: { type: 'string', default: '' },
      'fail-on': { type: 'string', default: '' },
      'output-dir': { type: 'string', default: '' },
      'afdocs-config': { type: 'string', default: '' },
      'accept-file': { type: 'string', default: '' },
      config: { type: 'string', default: '' },
      profile: { type: 'string', default: '' },
      quiet: { type: 'boolean', default: false },
      version: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  });
  if (values.help) return { kind: 'help' };
  if (values.version) return { kind: 'version' };
  const [command, ...urls] = positionals;
  if (command === undefined) throw new Error('give a command');
  if (command !== 'scan') throw new Error(`unknown command '${command}'`);
  const options = parseInputs({
    urls: urls.join('\n'),
    scanners: values.scanners,
    failOn: values['fail-on'],
    outputDir: values['output-dir'],
    afdocsConfig: values['afdocs-config'],
    acceptFile: values['accept-file'],
    config: values.config,
    profile: values.profile,
  }, log);
  return { kind: 'scan', options, quiet: values.quiet };
}

function errorLine(error: unknown): string {
  return logLine(error instanceof Error ? error.message : String(error));
}

// 0 done, 1 a failing rule with --fail-on fail or an unexpected error,
// 2 a wrong command line or input, before any scan
export async function cli(argv: string[], io: CliIo): Promise<0 | 1 | 2> {
  // the log goes to stderr, so stdout holds the summary alone
  const log = (line: string): void => io.stderr(`${logLine(line)}\n`);
  let command: Command;
  try {
    command = parseCommand(argv, log);
  } catch (error) {
    io.stderr(`agentic-rollcall: ${errorLine(error)}\n\n${USAGE}`);
    return 2;
  }
  if (command.kind !== 'scan') {
    io.stdout(command.kind === 'help' ? USAGE : `${TOOL.version}\n`);
    return 0;
  }
  try {
    const { brief, files, exitCode, failure } = await run(command.options, io.runEnv(log));
    // The brief is not neutralised here: render/markdown.ts escapes the
    // brackets of scanner and input text in it, and breaks the token in the
    // code spans of an add-on's text, so it holds no `##[`. A path is no
    // markdown, and is printed so that it can be copied.
    if (!command.quiet) {
      io.stdout(`${brief}\nFiles: ${logLine(command.options.outputDir)}\nFix prompts: ${logLine(files.fixPrompts)}\n`);
    }
    if (failure !== null) io.stderr(`agentic-rollcall: ${errorLine(failure)}\n`);
    return exitCode;
  } catch (error) {
    io.stderr(`agentic-rollcall: ${errorLine(error)}\n`);
    return 1;
  }
}

/* v8 ignore next -- runs only as the program, never when imported */
if (import.meta.main) finish(await cli(process.argv.slice(2), liveIo(process)));
